package pt.tiagodias.sop.planning;

import pt.tiagodias.sop.audit.Activity;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.YearMonth;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.identity.UtilizadorRepository;

@RestController
@RequestMapping("/api/v1/stocks")
public class StockController {
    private final JdbcTemplate db;
    private final UtilizadorRepository users;
    private final PlanQueries plans;

    public StockController(JdbcTemplate db, UtilizadorRepository users, PlanQueries plans) {
        this.db=db;
        this.users=users;
        this.plans=plans;
    }

    public record Policy(Long produtoId, YearMonth inicio, BigDecimal saldo, Integer prazo,
                         Integer reserva, Integer cobertura, Long versao) {}
    public record ProjectionInput(String planoId, String produtoId, String produto, String unidade,
                                  String periodo, String quantidade, Policy politica) {}

    @GetMapping({"","/{id}"})
    public List<ProjectionInput> read(@PathVariable(required=false) Long id) {
        if(id!=null) plans.get(id);
        String sql="""
            SELECT s.*,l.codigo_produto,l.unidade,l.periodo,l.quantidade_aprovada
            FROM politica_stock s JOIN linha_plano l ON l.plano_id=s.plano_id AND l.produto_id=s.produto_id
            WHERE l.periodo>=s.inicio AND l.periodo<DATE_ADD(s.inicio, INTERVAL 12 MONTH)
            """+(id==null?"":" AND s.plano_id=? ")+ " ORDER BY s.plano_id DESC,s.produto_id,l.periodo";
        return db.query(sql,(rs,n)->new ProjectionInput(rs.getString("plano_id"),rs.getString("produto_id"),
            rs.getString("codigo_produto"),rs.getString("unidade"),rs.getString("periodo").substring(0,7),
            rs.getBigDecimal("quantidade_aprovada").toPlainString(),
            new Policy(rs.getLong("produto_id"),YearMonth.from(rs.getDate("inicio").toLocalDate()),
                rs.getBigDecimal("saldo"),rs.getInt("prazo"),rs.getInt("reserva"),rs.getInt("cobertura"),
                rs.getLong("versao"))),id==null?new Object[0]:new Object[]{id});
    }

    public record Batch(java.util.Map<Long,Long> versoes,Integer prazo,Integer reserva,Integer cobertura) {}

    private String snapshot(long plan,long product) {
        return db.queryForList("""
                SELECT CONCAT('Saldo ',saldo,' · Prazo ',prazo,' dias · Reserva ',reserva,' dias · Cobertura ',cobertura,
                    ' (meses) · Início ',DATE_FORMAT(inicio,'%m/%Y'))
                FROM politica_stock WHERE plano_id=? AND produto_id=? FOR UPDATE
                """,String.class,plan,product).stream().findFirst().orElse(null);
    }

    private void log(long plan,long product,String previous) {
        Activity.record(db,"Stocks","Política de stock guardada",plan,"Produto #"+product,previous,snapshot(plan,product));
    }

    @PutMapping("/{id}/regras")
    @Transactional
    public int changeRules(@PathVariable long id,@RequestBody Batch b,Principal principal) {
        plans.get(id);
        if(b.versoes()==null || b.versoes().isEmpty()
            || (b.prazo()==null && b.reserva()==null && b.cobertura()==null)
            || (b.prazo()!=null && (b.prazo()<0 || b.prazo()>365))
            || (b.reserva()!=null && (b.reserva()<0 || b.reserva()>365))
            || (b.cobertura()!=null && (b.cobertura()<1 || b.cobertura()>3)))
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"Verifica os produtos e os prazos.");
        long author=users.findByEmail(principal.getName()).orElseThrow().getId();
        for(var product:new java.util.TreeMap<>(b.versoes()).entrySet()) {
            String before=snapshot(id,product.getKey());
            int updated=db.update("""
                UPDATE politica_stock SET prazo=COALESCE(?,prazo),reserva=COALESCE(?,reserva),
                cobertura=COALESCE(?,cobertura),autor_id=?,versao=versao+1
                WHERE plano_id=? AND produto_id=? AND versao=?
                """,b.prazo(),b.reserva(),b.cobertura(),author,id,product.getKey(),product.getValue());
            if(updated!=1) throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Os dados de stock mudaram. Nenhuma regra foi alterada. Atualiza a página.");
            log(id,product.getKey(),before);
        }
        return b.versoes().size();
    }

    @PutMapping("/{id}")
    @Transactional
    public long save(@PathVariable long id,@RequestBody Policy p,Principal principal) {
        plans.get(id);
        if(p.inicio()==null || p.produtoId()==null || p.saldo()==null || p.saldo().signum()<0 ||
           p.saldo().scale()>4 || p.saldo().compareTo(BigDecimal.valueOf(1000000000))>0 ||
           p.prazo()==null || p.prazo()<0 || p.prazo()>365 || p.reserva()==null ||
           p.reserva()<0 || p.reserva()>365 || p.cobertura()==null || p.cobertura()<1 ||
           p.cobertura()>3 || p.versao()==null || p.versao()<0)
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"Verifica o stock, os prazos e a cobertura.");
        var start=p.inicio().atDay(1);
        if(db.queryForObject("SELECT COUNT(*) FROM linha_plano WHERE plano_id=? AND produto_id=? AND periodo=?",
                Integer.class,id,p.produtoId(),start)!=1)
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"Produto ou mês fora do plano.");
        long author=users.findByEmail(principal.getName()).orElseThrow().getId();
        String before=p.versao()==0?null:snapshot(id,p.produtoId());
        int updated;
        if(p.versao()==0) {
            try {
                updated=db.update("INSERT INTO politica_stock(plano_id,produto_id,inicio,saldo,prazo,reserva,cobertura,versao,autor_id) VALUES(?,?,?,?,?,?,?,1,?)",
                    id,p.produtoId(),start,p.saldo(),p.prazo(),p.reserva(),p.cobertura(),author);
            } catch(org.springframework.dao.DuplicateKeyException conflict) { updated=0; }
        } else {
            updated=db.update("UPDATE politica_stock SET inicio=?,saldo=?,prazo=?,reserva=?,cobertura=?,autor_id=?,versao=versao+1 WHERE plano_id=? AND produto_id=? AND versao=?",
                start,p.saldo(),p.prazo(),p.reserva(),p.cobertura(),author,id,p.produtoId(),p.versao());
        }
        if(updated!=1) throw new ResponseStatusException(HttpStatus.CONFLICT,"A equipa já atualizou estes dados. Atualiza a página.");
        log(id,p.produtoId(),before);
        return p.versao()+1;
    }
}
