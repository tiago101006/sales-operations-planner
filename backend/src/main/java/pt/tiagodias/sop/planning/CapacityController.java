package pt.tiagodias.sop.planning;

import java.math.BigDecimal;
import java.security.Principal;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.identity.UtilizadorRepository;
import pt.tiagodias.sop.imports.ImportQueries;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api/v1/capacidade")
public class CapacityController {
    private final JdbcTemplate db;
    private final PlanQueries plans;
    private final UtilizadorRepository users;
    private final JsonMapper json;

    public CapacityController(JdbcTemplate db, PlanQueries plans, UtilizadorRepository users, JsonMapper json) {
        this.db=db;
        this.plans=plans;
        this.users=users;
        this.json=json;
    }

    public record Center(String nome, Map<String, BigDecimal> horas) {}
    public record Assignment(Integer centro, BigDecimal minutos) {}
    public record Setup(List<Center> centros, Map<String, Assignment> produtos) {}
    public record Input(Long id, String nome, Long versao, Setup configuracao) {}
    public record Snapshot(long id, String nome, long versao, Setup configuracao, Instant atualizadoEm, String autor) {}

    @GetMapping("/{id}")
    public Object read(@PathVariable long id, @RequestParam(required=false) Long simulacao,
                       @RequestParam(required=false) Long versao, @RequestParam(defaultValue="false") boolean lista) {
        plans.get(id);
        require(versao==null || (simulacao!=null && !lista),"Seleciona uma simulação para consultar a versão.");
        boolean history=simulacao!=null && (lista || versao!=null);
        String sql="SELECT p.id,c.nome,c.versao,c.atualizado_em,u.nome AS autor"+
            (lista ? "" : ",c.configuracao")+" FROM capacidade_plano p "+
            (history ? "JOIN capacidade_versao c ON c.simulacao_id=p.id " : "JOIN capacidade_plano c ON c.id=p.id ")+
            "JOIN utilizador u ON u.id=c.atualizado_por WHERE p.plano_id=?";
        var args=new ArrayList<Long>();
        args.add(id);
        if(simulacao!=null) { sql+=" AND p.id=?"; args.add(simulacao); }
        if(versao!=null) { sql+=" AND c.versao=?"; args.add(versao); }
        sql+=history ? " ORDER BY c.versao DESC" : " ORDER BY c.atualizado_em DESC,p.id DESC";
        var results=db.query(sql+(lista ? "" : " LIMIT 1"),(rs,n)->new Snapshot(
            rs.getLong("id"),rs.getString("nome"),rs.getLong("versao"),
            lista ? null : json.readValue(rs.getString("configuracao"),Setup.class),
            ImportQueries.instant(rs,"atualizado_em"),rs.getString("autor")),args.toArray());
        if(simulacao!=null && results.isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Simulação ou versão não encontrada.");
        if(lista) return results;
        return results.stream().findFirst().orElse(new Snapshot(0,"Capacidade inicial",0,null,null,null));
    }

    private static void require(boolean valid, String message) {
        if (!valid) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,message);
    }

    private static boolean time(BigDecimal value) {
        return value!=null && value.signum()>=0 && value.scale()<=4 && value.scale()>=-6
                && value.compareTo(BigDecimal.valueOf(1000000))<=0;
    }

    private void validate(long id, Setup setup) {
        require(setup!=null && setup.centros()!=null && !setup.centros().isEmpty(),"Indica um centro de trabalho.");
        var months=new HashSet<String>();
        var products=new HashSet<String>();
        db.query("SELECT produto_id,periodo FROM linha_plano WHERE plano_id=?",rs -> {
            months.add(rs.getDate(2).toLocalDate().toString().substring(0,7));
            products.add(rs.getString(1));
        },id);
        require(setup.produtos()!=null && products.equals(setup.produtos().keySet()),"Indica o tempo de produção de cada produto do plano.");
        var names=new HashSet<String>();
        for(var c:setup.centros()) {
            require(c!=null && c.nome()!=null && !c.nome().isBlank() && c.nome().length()<=80
                && names.add(c.nome().strip().toLowerCase(Locale.ROOT)),"Dá um nome diferente a cada centro de trabalho.");
            require(c.horas()!=null && months.equals(c.horas().keySet()) && c.horas().values().stream().allMatch(CapacityController::time),
                "Indica as horas disponíveis em todos os meses do plano.");
        }
        for(var a:setup.produtos().values()) {
            require(a!=null && a.centro()!=null && a.centro()>=0 && a.centro()<setup.centros().size(),
                "Associa cada produto a um centro de trabalho.");
            require(time(a.minutos()) && a.minutos().signum()>0,"O tempo por unidade deve ser positivo e ter até quatro casas decimais.");
        }
    }

    @PutMapping("/{id}")
    @Transactional
    public Object save(@PathVariable long id,@RequestBody Input input, Principal principal) {
        plans.get(id);
        validate(id,input.configuracao());
        // Lock the parent even on the first write, before the configuration exists.
        db.queryForObject("SELECT id FROM plano_publicado WHERE id=? FOR UPDATE",Long.class,id);
        String name=input.nome()==null ? "Capacidade inicial" : input.nome().strip();
        require(!name.isBlank() && name.length()<=100,"Indica um nome com até 100 caracteres.");
        Long simulation=input.id();
        var sameName=db.query("SELECT id FROM capacidade_plano WHERE plano_id=? AND nome=? FOR UPDATE",
                (rs,n)->rs.getLong(1),id,name).stream().findFirst().orElse(null);
        // Older clients only knew the original configuration.
        if(simulation==null && input.nome()==null && !Long.valueOf(0).equals(input.versao())) simulation=sameName;
        if(sameName!=null && !sameName.equals(simulation))
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Já existe uma simulação com esse nome neste plano.");
        var author=users.findByEmail(principal.getName()).orElseThrow().getId();
        var data=json.writeValueAsString(input.configuracao());
        if(simulation==null && Long.valueOf(0).equals(input.versao())) {
            db.update("INSERT INTO capacidade_plano(plano_id,nome,configuracao,versao,atualizado_por) VALUES (?,?,?,1,?)",id,name,data,author);
            simulation=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
        } else if(simulation==null || db.update("UPDATE capacidade_plano SET nome=?,configuracao=?,versao=versao+1,atualizado_por=? WHERE plano_id=? AND id=? AND versao=?",
                name,data,author,id,simulation,input.versao())!=1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"A equipa já alterou a capacidade. Atualiza a página antes de voltar a guardar.");
        }
        db.update("INSERT INTO capacidade_versao SELECT id,versao,nome,configuracao,atualizado_por,atualizado_em FROM capacidade_plano WHERE id=?",simulation);
        return read(id,simulation,null,false);
    }
}
