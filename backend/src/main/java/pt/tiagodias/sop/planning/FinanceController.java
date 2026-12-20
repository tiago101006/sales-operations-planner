package pt.tiagodias.sop.planning;

import pt.tiagodias.sop.audit.Activity;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.Instant;
import java.util.HashSet;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.identity.UtilizadorRepository;
import pt.tiagodias.sop.imports.ImportQueries;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api/v1/financeiro")
public class FinanceController {
    private final JdbcTemplate db;
    private final PlanQueries plans;
    private final UtilizadorRepository users;
    private final JsonMapper json;

    public FinanceController(JdbcTemplate db, PlanQueries plans, UtilizadorRepository users, JsonMapper json) {
        this.db=db;
        this.plans=plans;
        this.users=users;
        this.json=json;
    }

    public record Product(BigDecimal preco, BigDecimal custo, BigDecimal armazenagem) {}
    public record Budget(BigDecimal fixos, BigDecimal limite, BigDecimal encomenda,
                         BigDecimal suplemento, Map<String,Product> produtos) {}
    public record Input(Long versao, Budget parametros) {}
    public record Snapshot(long versao, Budget parametros, String autor, Instant atualizadoEm) {}

    @GetMapping("/{id}")
    public Snapshot read(@PathVariable long id) {
        plans.get(id);
        return db.query("""
            SELECT o.versao,o.parametros,u.nome,o.atualizado_em FROM orcamento_plano o
            JOIN utilizador u ON u.id=o.autor_id WHERE o.plano_id=?
            """,(rs,n)->new Snapshot(rs.getLong("versao"),json.readValue(rs.getString("parametros"),Budget.class),
                rs.getString("nome"),ImportQueries.instant(rs,"atualizado_em")),id)
            .stream().findFirst().orElse(new Snapshot(0,null,null,null));
    }

    private boolean valid(BigDecimal amount,int scale) {
        return amount!=null && amount.signum()>=0 && amount.stripTrailingZeros().scale()<=scale
            && amount.compareTo(BigDecimal.valueOf(1000000000))<=0;
    }

    private static String summary(Budget b) {
        return "Custos fixos "+b.fixos()+" € · Limite "+(b.limite()==null?"não definido":b.limite()+" €")
                +" · Encomenda "+b.encomenda()+" € · Hora extra "+b.suplemento()+" €";
    }

    @PutMapping("/{id}")
    @Transactional
    public Snapshot save(@PathVariable long id,@RequestBody Input input,Principal principal) {
        plans.get(id);
        var b=input.parametros();
        var products=new HashSet<>(db.queryForList(
            "SELECT DISTINCT produto_id FROM linha_plano WHERE plano_id=?",String.class,id));
        if(b==null || !valid(b.fixos(),2) || (b.limite()!=null && !valid(b.limite(),2))
                || !valid(b.encomenda(),2) || !valid(b.suplemento(),2)
                || b.produtos()==null || !products.equals(b.produtos().keySet())
                || b.produtos().values().stream().anyMatch(p->p==null || !valid(p.preco(),4)
                    || !valid(p.custo(),4) || !valid(p.armazenagem(),4))) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                "Verifica os montantes e os preços de todos os produtos do plano.");
        }
        db.queryForObject("SELECT id FROM plano_publicado WHERE id=? FOR UPDATE",Long.class,id);
        long current=db.query("SELECT versao FROM orcamento_plano WHERE plano_id=? FOR UPDATE",
                (rs,n)->rs.getLong(1),id).stream().findFirst().orElse(0L);
        if(input.versao()==null || input.versao()!=current)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"O orçamento foi atualizado por outra pessoa. Recarrega a página antes de guardar.");
        long author=users.findByEmail(principal.getName()).orElseThrow().getId();
        Budget previous=current==0?null:json.readValue(db.queryForObject(
                "SELECT parametros FROM orcamento_plano WHERE plano_id=? FOR UPDATE",String.class,id),Budget.class);
        String data=json.writeValueAsString(b);
        if(current==0) db.update("INSERT INTO orcamento_plano(plano_id,parametros,autor_id,versao) VALUES (?,?,?,1)",id,data,author);
        else db.update("UPDATE orcamento_plano SET parametros=?,autor_id=?,versao=versao+1 WHERE plano_id=?",data,author,id);
        long changes=b.produtos().entrySet().stream().filter(e->previous==null ||
                !e.getValue().equals(previous.produtos().get(e.getKey()))).count();
        Activity.record(db,"Orçamento","Orçamento guardado",id,"Versão "+(current+1)+" · Produtos com preços ou custos alterados: "+changes,
                previous==null?null:summary(previous),summary(b));
        return read(id);
    }
}
