package pt.tiagodias.sop.planning;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/abcxyz")
@Transactional(readOnly=true)
public class SegmentationController {
    private final JdbcTemplate db;
    private final FinanceController finance;

    public SegmentationController(JdbcTemplate db,FinanceController finance) {
        this.db=db;
        this.finance=finance;
    }

    public record Plan(String id,String inicio,String fim,boolean orcamento) {}
    public record Item(String id,String codigo,String nome,String unidade,BigDecimal quantidade,
                       BigDecimal custo,BigDecimal valor,BigDecimal peso,String abc,
                       int registos,Double media,Double cv,String xyz) {}
    public record Analysis(String lote,String serie,YearMonth inicio,YearMonth fim,long versao,
                           BigDecimal total,List<Item> produtos) {}

    @GetMapping
    public List<Plan> plans() {
        return db.query("""
            SELECT p.id,MIN(l.periodo) inicio,MAX(l.periodo) fim,o.plano_id IS NOT NULL orcamento
            FROM plano_publicado p JOIN linha_plano l ON l.plano_id=p.id
            LEFT JOIN orcamento_plano o ON o.plano_id=p.id
            GROUP BY p.id,p.publicado_em,o.plano_id ORDER BY orcamento DESC,p.publicado_em DESC,p.id DESC
            """,(r,n)->new Plan(r.getString("id"),r.getString("inicio").substring(0,7),
                r.getString("fim").substring(0,7),r.getBoolean("orcamento")));
    }

    record Source(String lot,String series,YearMonth end) {}
    record Row(String id,String code,String name,String unit,BigDecimal quantity,BigDecimal cost,
               int count,Double mean,Double deviation) {
        BigDecimal value() { return cost==null?null:quantity.multiply(cost); }
    }

    @GetMapping("/{id}")
    public Analysis analyse(@PathVariable long id,@RequestParam(defaultValue="12") int meses,
                            @RequestParam(required=false) String simulacao) {
        if(meses!=6 && meses!=12) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Escolhe 6 ou 12 meses.");
        if(simulacao!=null && (!simulacao.matches("[0-9]{1,9}([.][0-9]{1,4})?") || new BigDecimal(simulacao).signum()<=0))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Indica um custo positivo com até quatro casas decimais.");
        var snapshot=finance.read(id);
        BigDecimal estimate=simulacao!=null && snapshot.versao()==0?new BigDecimal(simulacao):null;
        Map<String,FinanceController.Product> costs=snapshot.parametros()==null?Map.of():snapshot.parametros().produtos();
        var source=db.queryForObject("""
            SELECT f.lote_historico_id,f.tipo_serie,f.ultimo_periodo_treino
            FROM plano_publicado p JOIN revisao_cenario r ON r.id=p.revisao_id
            JOIN execucao_previsao f ON f.id=r.execucao_id WHERE p.id=?
            """,(r,n)->new Source(r.getString(1),r.getString(2),YearMonth.from(r.getDate(3).toLocalDate())),id);
        var start=source.end().minusMonths(meses-1);
        // Aggregate the plan before joining observations so each month contributes exactly once.
        var rows=db.query("""
            SELECT l.produto_id,l.codigo,l.unidade,l.quantidade,u.nome,COUNT(o.id) meses,
                   AVG(o.quantidade) media,STDDEV_POP(o.quantidade) desvio
            FROM (SELECT produto_id,MAX(codigo_produto) codigo,MAX(unidade) unidade,SUM(quantidade_aprovada) quantidade
                  FROM linha_plano WHERE plano_id=? GROUP BY produto_id) l
            JOIN produto u ON u.id=l.produto_id
            JOIN plano_publicado p ON p.id=?
            JOIN revisao_cenario r ON r.id=p.revisao_id JOIN execucao_previsao f ON f.id=r.execucao_id
            LEFT JOIN observacao o ON o.lote_id=f.lote_historico_id AND o.tipo=f.tipo_serie AND o.produto_id=l.produto_id
              AND o.periodo BETWEEN ? AND f.ultimo_periodo_treino AND o.disponivel_em<=f.corte_temporal
            GROUP BY l.produto_id,l.codigo,l.unidade,l.quantidade,u.nome
            """,(r,n)->{
                String key=r.getString("produto_id");
                var price=costs.get(key);
                int count=r.getInt("meses");
                return new Row(key,r.getString("codigo"),r.getString("nome"),r.getString("unidade"),
                    r.getBigDecimal("quantidade"),price==null?estimate:price.custo(),count,
                    count==meses?r.getDouble("media"):null,count==meses?r.getDouble("desvio"):null);
            },id,id,start.atDay(1));
        return classify(source,start,snapshot.versao(),rows);
    }

    static Analysis classify(Source source,YearMonth start,long version,List<Row> rows) {
        var ranked=rows.stream().sorted(Comparator.comparing(Row::value,Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Row::code).thenComparing(Row::id)).toList();
        var total=ranked.stream().map(Row::value).filter(java.util.Objects::nonNull).reduce(BigDecimal.ZERO,BigDecimal::add);
        var items=new ArrayList<Item>();
        BigDecimal previous=null, cumulative=BigDecimal.ZERO;
        String band=null;
        for(var row:ranked) {
            var value=row.value();
            BigDecimal share=null;
            if(value!=null && total.signum()>0) {
                // Classify equal values together, using the share before their group.
                if(previous==null || value.compareTo(previous)!=0) {
                    band=cumulative.compareTo(total.multiply(new BigDecimal("0.80")))<0?"A":
                         cumulative.compareTo(total.multiply(new BigDecimal("0.95")))<0?"B":"C";
                }
                share=value.movePointRight(2).divide(total,6,RoundingMode.HALF_UP);
                cumulative=cumulative.add(value);
                previous=value;
            } else band=null;
            Double cv=row.mean()==null || row.mean()==0?null:100*row.deviation()/row.mean();
            String xyz=cv==null?null:cv<=10?"X":cv<=25?"Y":"Z";
            items.add(new Item(row.id(),row.code(),row.name(),row.unit(),row.quantity(),row.cost(),value,
                share,band,row.count(),row.mean(),cv,xyz));
        }
        return new Analysis(source.lot(),source.series(),start,source.end(),version,total,items);
    }
}
