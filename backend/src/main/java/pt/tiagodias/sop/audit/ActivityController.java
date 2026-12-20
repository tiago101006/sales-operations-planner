package pt.tiagodias.sop.audit;

import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.identity.*;
import pt.tiagodias.sop.imports.ImportQueries;
import static pt.tiagodias.sop.planning.CalendarController.LISBON;

@RestController
@RequestMapping("/api/v1/atividade")
@Transactional(readOnly=true)
public class ActivityController {
    private final NamedParameterJdbcTemplate db;
    private final UtilizadorRepository users;
    private static final int PAGE=20, EXPORT=5000;
    private static final DateTimeFormatter LOCAL=DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss").withZone(LISBON);

    public ActivityController(NamedParameterJdbcTemplate db,UtilizadorRepository users) {
        this.db=db;
        this.users=users;
    }

    // Keep existing business events as the source of truth, including events before V17.
    private static final String EVENTS="""
        SELECT CONCAT('A',id) chave,ocorrido_em instante,autor_id,area,acao,referencia,detalhe,anterior,novo FROM atividade
        UNION ALL
        SELECT CONCAT('L',id),importado_em,importado_por,'Importações',
            CASE estado WHEN 'REJEITADO' THEN 'Lote rejeitado' WHEN 'VALIDADO' THEN 'Lote validado' ELSE 'Lote recebido' END,
            id,CONCAT(nome_ficheiro,' · Registos: ',total_linhas),NULL,NULL FROM lote
        UNION ALL
        SELECT CONCAT('F',id),criado_em,criado_por,'Previsões','Previsão criada',id,
            CONCAT('Lote #',lote_historico_id,' · Horizonte de ',horizonte_meses,' meses'),NULL,NULL FROM execucao_previsao
        UNION ALL
        SELECT CONCAT('B',id),criado_em,criado_por,'Modelos','Comparação de modelos',id,
            CONCAT('Lote #',lote_id),NULL,NULL FROM backtest
        UNION ALL
        SELECT CONCAT('R',r.id),r.ocorrido_em,r.autor_id,'Cenários',
            CASE r.tipo WHEN 'CRIACAO' THEN 'Revisão criada' WHEN 'AJUSTE' THEN 'Quantidade ajustada'
            WHEN 'SUBMISSAO' THEN 'Revisão submetida' WHEN 'APROVACAO' THEN 'Revisão aprovada' ELSE 'Revisão devolvida' END,
            r.revisao_id,CONCAT_WS(' · ',CONCAT('Produto #',a.produto_id),DATE_FORMAT(a.periodo,'%m/%Y'),COALESCE(a.justificacao,r.motivo,'')),
            CAST(a.valor_anterior AS CHAR),CAST(a.valor_novo AS CHAR)
            FROM evento_revisao r LEFT JOIN ajuste a ON a.evento_id=r.id
        UNION ALL
        SELECT CONCAT('P',p.id),p.publicado_em,e.autor_id,'Planos','Plano publicado',p.id,
            CONCAT('Revisão #',p.revisao_id),NULL,NULL FROM plano_publicado p JOIN evento_revisao e ON e.id=p.evento_aprovacao_id
        UNION ALL
        SELECT CONCAT('M',id),criado_em,criado_por,'Monitorização','Avaliação criada',id,
            CONCAT('Plano #',plano_id,' · ',DATE_FORMAT(periodo_inicio,'%m/%Y'),' a ',DATE_FORMAT(periodo_fim,'%m/%Y')),NULL,NULL FROM avaliacao
        UNION ALL
        SELECT CONCAT('I',avaliacao_id),solicitado_em,criado_por,'Análises','Análise solicitada',avaliacao_id,
            CONCAT('Avaliação #',avaliacao_id),NULL,NULL FROM analise_inteligente
        UNION ALL
        SELECT CONCAT('C',v.simulacao_id,'-',v.versao),v.atualizado_em,v.atualizado_por,'Capacidade','Capacidade guardada',
            c.plano_id,CONCAT(v.nome,' · Simulação #',v.simulacao_id),IF(v.versao>1,CONCAT('Versão ',v.versao-1),NULL),
            CONCAT('Versão ',v.versao) FROM capacidade_versao v JOIN capacidade_plano c ON c.id=v.simulacao_id
        UNION ALL
        SELECT CONCAT('D',id),criado_em,autor_id,'Reuniões','Decisão registada',reuniao_id,
            CONCAT('Decisão #',id,' · ',texto),NULL,NULL FROM decisao_reuniao
        UNION ALL
        SELECT CONCAT('E',id),alterado_em,alterado_por,'Equipa',IF(ativo_novo,'Conta reativada','Conta desativada'),
            utilizador_id,CONCAT('Conta #',utilizador_id),IF(ativo_anterior,'Ativa','Inativa'),IF(ativo_novo,'Ativa','Inativa')
            FROM evento_estado_utilizador
        UNION ALL
        SELECT CONCAT('V',id),criado_em,criado_por,'Equipa','Convite criado',utilizador_id,
            CONCAT('Conta #',utilizador_id),NULL,NULL FROM convite_utilizador
        UNION ALL
        SELECT CONCAT('U',id),usado_em,utilizador_id,'Conta','Conta ativada',utilizador_id,
            CONCAT('Conta #',utilizador_id),NULL,NULL FROM convite_utilizador WHERE usado_em IS NOT NULL
        """;
    public record Filter(String q,String area,String acao,Long autor,LocalDate desde,LocalDate ate,Integer page) {}
    public record Entry(String chave,Instant instante,String autorId,String autor,String area,String acao,
                        String referencia,String detalhe,String anterior,String novo) {}
    public record Member(String id,String nome) {}
    public record Page(List<Entry> items,long total,int pagina,int tamanho,List<Member> autores,List<String> areas,List<String> acoes) {}
    private record Query(String from,Map<String,Object> args) {}

    private Query query(Utilizador user,Filter f) {
        Map<String,Object> args=new HashMap<>();
        boolean admin=user.getPapeis().contains(Papel.ADMIN);
        if (!admin && f.autor()!=null && !f.autor().equals(user.getId()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if ((f.page()!=null && f.page()<0) || (f.q()!=null && f.q().length()>150)
            || (f.desde()!=null && f.ate()!=null && f.desde().isAfter(f.ate())))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Verifica as datas e os filtros de pesquisa.");
        String sql=" FROM ("+EVENTS+") e JOIN utilizador u ON u.id=e.autor_id WHERE 1=1";
        if (!admin || f.autor()!=null) {
            sql+=" AND e.autor_id=:actor";
            args.put("actor",admin?f.autor():user.getId());
        }
        if (user.getPapeis().stream().allMatch(p->p==Papel.CONSUMIDOR)) sql+=" AND e.area='Conta'";
        if (f.area()!=null && !f.area().isBlank()) { sql+=" AND e.area=:area"; args.put("area",f.area()); }
        if (f.acao()!=null && !f.acao().isBlank()) { sql+=" AND e.acao=:action"; args.put("action",f.acao()); }
        if (f.desde()!=null) { sql+=" AND e.instante>=:start"; args.put("start",utc(f.desde(),0)); }
        if (f.ate()!=null) { sql+=" AND e.instante<:end"; args.put("end",utc(f.ate(),1)); }
        if (f.q()!=null && !f.q().isBlank()) {
            sql+=" AND INSTR(CONCAT_WS(' ',u.nome,e.area,e.acao,CONCAT('#',e.referencia),e.detalhe,e.anterior,e.novo),:q)>0";
            args.put("q",f.q().strip());
        }
        return new Query(sql,args);
    }

    private static LocalDateTime utc(LocalDate day,int offset) {
        if (day.getYear()<1001 || day.getYear()>9998) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Data inválida.");
        return LocalDateTime.ofInstant(day.plusDays(offset).atStartOfDay(LISBON).toInstant(),ZoneOffset.UTC);
    }

    private List<Entry> rows(Query q,long offset,int count) {
        var args=new HashMap<>(q.args());
        args.put("limit",count);
        args.put("offset",offset);
        return db.query("SELECT e.*,u.nome"+q.from()+" ORDER BY e.instante DESC,e.chave DESC LIMIT :limit OFFSET :offset",
            args,(rs,n)->new Entry(rs.getString("chave"),ImportQueries.instant(rs,"instante"),rs.getString("autor_id"),
            rs.getString("nome"),rs.getString("area"),rs.getString("acao"),rs.getString("referencia"),
            rs.getString("detalhe"),rs.getString("anterior"),rs.getString("novo")));
    }

    @GetMapping
    public Page list(Principal principal,@ModelAttribute Filter filter) {
        var user=users.findByEmail(principal.getName()).orElseThrow();
        var q=query(user,filter);
        var scope=query(user,new Filter(null,null,null,null,null,null,null));
        var areas=new TreeSet<String>();
        var actions=new TreeSet<String>();
        db.query("SELECT DISTINCT e.area,e.acao"+scope.from(),scope.args(),rs->{
            areas.add(rs.getString(1));
            actions.add(rs.getString(2));
        });
        List<Member> people=user.getPapeis().contains(Papel.ADMIN) ?
                db.query("SELECT id,nome FROM utilizador ORDER BY nome,id",(rs,i)->new Member(rs.getString(1),rs.getString(2))) : List.of();
        long total=db.queryForObject("SELECT COUNT(*)"+q.from(),q.args(),Long.class);
        int page=Math.min(filter.page()==null?0:filter.page(),(int)Math.max(0,(total-1)/PAGE));
        return new Page(rows(q,(long)page*PAGE,PAGE),total,page,PAGE,people,List.copyOf(areas),List.copyOf(actions));
    }

    @GetMapping("/exportacao.csv")
    public ResponseEntity<byte[]> export(Principal principal,@ModelAttribute Filter filter) {
        var user=users.findByEmail(principal.getName()).orElseThrow();
        var items=rows(query(user,filter),0,EXPORT+1);
        if (items.size()>EXPORT) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                "Seleciona um período com até 5000 registos para exportar.");
        var csv=new StringBuilder("\uFEFFData e hora (Lisboa);Utilizador;Nome;Área;Ação;Referência;Detalhe;Antes;Depois\r\n");
        for (var item:items) {
            var fields=new StringJoiner(";");
            for (String value:new String[]{LOCAL.format(item.instante()),item.autorId(),item.autor(),item.area(),
                    item.acao(),item.referencia(),item.detalhe(),item.anterior(),item.novo()}) {
                String text=value==null?"":value.replaceAll("[\\r\\n\\t]+"," ");
                if (text.stripLeading().matches("(?s)^[=+@-].*")) text="'"+text;
                fields.add("\""+text.replace("\"","\"\"")+"\"");
            }
            csv.append(fields).append("\r\n");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType("text/csv;charset=UTF-8"))
                .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"NexoPlan-atividade.csv\"")
                .body(csv.toString().getBytes(StandardCharsets.UTF_8));
    }
}
