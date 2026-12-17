package pt.tiagodias.sop.reports;

import java.io.IOException;
import java.time.*;
import java.util.*;
import java.util.function.IntFunction;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.forecasting.ForecastQueries;
import pt.tiagodias.sop.monitoring.*;
import pt.tiagodias.sop.planning.PlanQueries;
import pt.tiagodias.sop.scenarios.ScenarioQueries;
import static pt.tiagodias.sop.reports.PlanningReport.*;

@RestController
@RequestMapping("/api/v1")
public class ReportController {
    private final ForecastQueries forecasts;
    private final PlanQueries plans;
    private final ScenarioQueries revisions;
    private final MonitoringQueries monitoring;
    private final InsightService insights;

    public ReportController(ForecastQueries forecasts,PlanQueries plans,ScenarioQueries revisions,
                            MonitoringQueries monitoring,InsightService insights) {
        this.forecasts=forecasts;
        this.plans=plans;
        this.revisions=revisions;
        this.monitoring=monitoring;
        this.insights=insights;
    }

    private static ResponseStatusException invalid(String text) {
        return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,text);
    }

    private static List<Row> rows(long count,IntFunction<List<Row>> fetch) {
        if(count>10000) throw invalid("O relatório aceita até 10 000 registos mensais.");
        if(count==0) throw invalid("Ainda não há quantidades para exportar.");
        List<Row> rows=new ArrayList<>();
        for(int page=0;rows.size()<count;page++) {
            var batch=fetch.apply(page);
            if(batch.isEmpty()) throw invalid("Não foi possível obter todos os registos do relatório.");
            rows.addAll(batch);
        }
        return rows;
    }

    private static ResponseEntity<byte[]> download(String file,PlanningReport report,boolean detail) throws IOException {
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename("NexoPlan-"+file+".pdf").build().toString())
                .body(report.render(detail));
    }

    @GetMapping("/planos/{id}/relatorio.pdf")
    @Transactional(readOnly=true)
    public ResponseEntity<byte[]> plan(@PathVariable long id,@RequestParam(defaultValue="false") boolean detalhe) throws IOException {
        var p=plans.get(id);
        var data=rows(p.totalLinhas(),page->plans.lines(id,page,200).items().stream().map(l->
            new Row(l.produto(),l.unidade(),l.periodo(),l.quantidadeBase(),l.quantidade(),null)).toList());
        return download("plano-"+id,new PlanningReport("Plano publicado #"+id,"Aprovado",
            "Cenário #"+p.cenarioId()+"   /   Revisão #"+p.revisaoId()+"   /   Publicado em "+date(p.publicadoEm()),data,null),detalhe);
    }

    @GetMapping("/execucoes-previsao/{id}/relatorio.pdf")
    @Transactional(readOnly=true)
    public ResponseEntity<byte[]> forecast(@PathVariable long id,@RequestParam(defaultValue="false") boolean detalhe) throws IOException {
        var f=forecasts.get(id);
        var data=rows(f.totalLinhas(),page->forecasts.lines(id,page,200).items().stream().map(l->
            new Row(l.produto(),l.unidade(),l.periodo(),l.quantidadeBase(),null,null)).toList());
        return download("previsao-"+id,new PlanningReport("Previsão #"+id,null,
            (f.metodo().equals("MEDIA_MOVEL")?"Média móvel":f.metodo())+"   /   Treino até "+month(f.ultimoPeriodoTreino())+
            "   /   Histórico #"+f.loteHistoricoId()+"   /   Gerada em "+date(f.criadoEm()),data,null),detalhe);
    }

    @GetMapping("/revisoes/{id}/relatorio.pdf")
    @Transactional(readOnly=true)
    public ResponseEntity<byte[]> revision(@PathVariable long id,@RequestParam(defaultValue="false") boolean detalhe) throws IOException {
        var r=revisions.revisao(id);
        var data=rows(r.totalLinhas(),page->revisions.linhas(id,page,200).items().stream().map(l->
            new Row(l.produto(),l.unidade(),l.periodo(),l.quantidadeBase(),l.quantidadeFinal(),null)).toList());
        return download("revisao-"+id,new PlanningReport("Cenário #"+r.cenarioId()+"   /   Revisão #"+id,"Cenário",
            revisions.cenario(Long.parseLong(r.cenarioId())).nome()+"   /   "+r.estado().replace('_',' ')+"   /   Previsão #"+r.execucaoId()+
            "   /   Fator "+r.fator().replace('.',',')+"   /   "+r.pressupostos().path("descricao").asText(),data,null),detalhe);
    }

    @GetMapping("/avaliacoes/{id}/relatorio.pdf")
    public ResponseEntity<byte[]> assessment(@PathVariable long id,@RequestParam(defaultValue="false") boolean detalhe,
            @RequestParam(required=false) Long produtoId,@RequestParam(required=false) String inicio,
            @RequestParam(required=false) String fim,@RequestParam(defaultValue="false") boolean analise) throws IOException {
        var a=monitoring.get(id);
        boolean scoped=produtoId!=null;
        if(scoped && (analise || inicio==null || fim==null) || !scoped && (inicio!=null || fim!=null))
            throw invalid("Seleciona a avaliação completa ou um produto e o respetivo período.");
        var data=rows(a.totalCelulas(),page->monitoring.cells(id,page,200).items().stream().map(c->
            new Row(c.produto(),c.unidade(),c.periodo(),c.quantidadeBase(),c.quantidadeAprovada(),c)).toList());
        if(scoped) {
            data=data.stream().filter(r->r.cell().produtoId().equals(produtoId.toString())
                && r.period().compareTo(inicio)>=0 && r.period().compareTo(fim)<=0).toList();
            if(data.isEmpty() || !data.get(0).period().equals(inicio) || !data.get(data.size()-1).period().equals(fim))
                throw invalid("Não existem dados para este produto e período.");
        }
        var insight=analise ? insights.get(id) : null;
        if(analise && (!"CONCLUIDA".equals(insight.estado()) || insight.analise()==null))
            throw invalid("A análise ainda não está disponível.");
        String name=(analise?"Análise inteligente":"Monitorização")+" #"+id+"   /   Plano #"+a.planoId();
        return download((analise?"analise-":"avaliacao-")+id+(scoped?"-produto-"+produtoId:""),
            new PlanningReport(name,"Aprovado","Realizados #"+a.loteRealizadosId()+
                (a.loteOperacionalId()==null?"   /   Sem lote operacional":"   /   Operacionais #"+a.loteOperacionalId())+
                "   /   Corte dos dados em "+date(a.corteRealizados()),data,insight),detalhe);
    }
}
