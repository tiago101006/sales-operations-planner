package pt.tiagodias.sop.planning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.time.*;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.audit.Activity;
import pt.tiagodias.sop.identity.*;
import pt.tiagodias.sop.imports.ImportQueries;

@RestController
@RequestMapping("/api/v1/ciclos")
@Transactional
public class CycleController {
    private final JdbcTemplate db;
    private final UtilizadorRepository users;
    public CycleController(JdbcTemplate db, UtilizadorRepository users) {
        this.db=db;
        this.users=users;
    }

    private static final List<String> STAGES=List.of("Recolha e validação de dados","Previsão da procura",
        "Capacidade produtiva","Gestão de stocks","Planeamento financeiro","Reunião executiva","Aprovação do plano");

    // Use the same evidence for the dashboard, calendar, inbox and closure check.
    public static final String PROGRESS="""
        SELECT e.*,c.mes,c.encerrado_em,
          CASE WHEN c.encerrado_em IS NOT NULL THEN 1 ELSE
          CASE e.ordem
            WHEN 1 THEN c.lote_id IS NOT NULL
            WHEN 2 THEN c.previsao_id IS NOT NULL
            WHEN 3 THEN EXISTS(SELECT 1 FROM capacidade_plano WHERE plano_id=c.plano_id)
            WHEN 4 THEN c.plano_id IS NOT NULL AND EXISTS(SELECT 1 FROM politica_stock WHERE plano_id=c.plano_id)
              AND NOT EXISTS(SELECT 1 FROM linha_plano l WHERE l.plano_id=c.plano_id AND NOT EXISTS
                  (SELECT 1 FROM politica_stock s WHERE s.plano_id=l.plano_id AND s.produto_id=l.produto_id))
            WHEN 5 THEN EXISTS(SELECT 1 FROM orcamento_plano WHERE plano_id=c.plano_id)
            WHEN 6 THEN EXISTS(SELECT 1 FROM compromisso m WHERE m.id=c.reuniao_id AND m.categoria='REUNIAO'
                        AND m.concluido=1 AND (m.plano_id IS NULL OR m.plano_id=c.plano_id))
            WHEN 7 THEN c.plano_id IS NOT NULL
          END END AS feita
        FROM etapa_ciclo e JOIN ciclo_mensal c ON c.id=e.ciclo_id
        """;

    public record NewCycle(@NotNull YearMonth mes) {}
    public record Version(@NotNull @PositiveOrZero Long versao) {}
    public record Links(@NotNull @PositiveOrZero Long versao,@Positive Long loteId,@Positive Long previsaoId,
                        @Positive Long planoId,@Positive Long reuniaoId) {}
    public record Edit(@NotNull @PositiveOrZero Long versao,@NotNull @Positive Long responsavelId,
                       @NotNull LocalDate prazo,@NotNull Boolean iniciada,@NotNull @Size(max=500) String nota) {}
    public record Step(int ordem,String titulo,String responsavelId,String responsavel,LocalDate prazo,
                       boolean iniciada,String nota,boolean feita) {}
    public record Cycle(String id,YearMonth mes,long versao,String loteId,String previsaoId,String planoId,
                        String reuniaoId,Instant encerradoEm,String encerradoPor) {}
    public record Board(LocalDate hoje,List<Cycle> ciclos,Cycle ciclo,List<Step> etapas) {}
    public record Option(String id,String nome,String planoId) {}
    public record Origin(String id,String nome,String loteId,String previsaoId) {}
    public record Options(List<Option> equipa,List<Origin> lotes,List<Origin> previsoes,List<Origin> planos,List<Option> reunioes) {}

    private List<Origin> origins(String sql) {
        return db.query(sql,(r,i)->new Origin(r.getString(1),r.getString(2),r.getString(3),r.getString(4)));
    }

    private List<Option> options(String sql) {
        return db.query(sql,(r,i)->new Option(r.getString(1),r.getString(2),r.getMetaData().getColumnCount()>2?r.getString(3):null));
    }

    @GetMapping("/opcoes")
    @Transactional(readOnly=true)
    public Options options() {
        return new Options(options(MeetingController.MEMBERS+" ORDER BY nome,id"),
            origins("""
                SELECT id, CONCAT(nome_ficheiro,' · ',DATE_FORMAT(importado_em,'%d/%m/%Y')), id, NULL
                FROM lote WHERE tipo='HISTORICO' AND estado='VALIDADO' ORDER BY id DESC
                """),
            origins("""
                SELECT id, CONCAT(metodo_pedido,' · treino até ',DATE_FORMAT(ultimo_periodo_treino,'%m/%Y')),
                       lote_historico_id, id
                FROM execucao_previsao WHERE estado='CONCLUIDA' ORDER BY id DESC
                """),
            origins("""
                SELECT p.id, CONCAT(DATE_FORMAT(DATE_ADD(e.ultimo_periodo_treino, INTERVAL 1 MONTH),'%m/%Y'),
                         ' a ',DATE_FORMAT(DATE_ADD(e.ultimo_periodo_treino, INTERVAL e.horizonte_meses MONTH),'%m/%Y'),
                         ' · publicado em ',DATE_FORMAT(p.publicado_em,'%d/%m/%Y')), e.lote_historico_id, e.id
                FROM plano_publicado p JOIN revisao_cenario r ON r.id=p.revisao_id
                JOIN execucao_previsao e ON e.id=r.execucao_id ORDER BY p.publicado_em DESC
                """),
            options("SELECT id,CONCAT(DATE_FORMAT(dia,'%d/%m/%Y'),' · ',titulo),plano_id FROM compromisso WHERE categoria='REUNIAO' ORDER BY dia DESC"));
    }

    private List<Step> steps(long id) {
        return db.query("SELECT s.*,u.nome FROM ("+PROGRESS+") s JOIN utilizador u ON u.id=s.responsavel_id WHERE ciclo_id=? ORDER BY ordem",
            (r,i)->new Step(r.getInt("ordem"),r.getString("titulo"),r.getString("responsavel_id"),r.getString("nome"),
                r.getObject("prazo",LocalDate.class),r.getBoolean("iniciada"),r.getString("nota"),r.getBoolean("feita")),id);
    }

    @GetMapping({"","/{id}"})
    @Transactional(readOnly=true)
    public Board read(@PathVariable(required=false) Long id) {
        LocalDate today=LocalDate.now(CalendarController.LISBON);
        var cycles=db.query("""
            SELECT c.*,u.nome FROM ciclo_mensal c LEFT JOIN utilizador u ON u.id=c.encerrado_por ORDER BY mes DESC
            """,(r,i)->new Cycle(r.getString("id"),YearMonth.from(r.getObject("mes",LocalDate.class)),r.getLong("versao"),
                r.getString("lote_id"),r.getString("previsao_id"),r.getString("plano_id"),r.getString("reuniao_id"),
                r.getTimestamp("encerrado_em")==null?null:ImportQueries.instant(r,"encerrado_em"),r.getString("nome")));
        if(id==null && cycles.isEmpty()) return new Board(today,cycles,null,List.of());
        // Prefer this month, then the latest unfinished month, then the nearest upcoming cycle.
        var month=YearMonth.from(today);
        var current=id==null ? cycles.stream().filter(c->c.mes().equals(month)).findFirst()
            .orElseGet(()->cycles.stream().filter(c->c.encerradoEm()==null && c.mes().isBefore(month)).findFirst()
            .orElseGet(()->cycles.stream().filter(c->c.encerradoEm()==null).min(Comparator.comparing(Cycle::mes)).orElse(cycles.get(0))))
            : cycles.stream().filter(c->c.id().equals(id.toString())).findFirst()
                .orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Ciclo inexistente."));
        return new Board(today,cycles,current,steps(Long.parseLong(current.id())));
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST,message);
    }
    private void lock(long id,long version) {
        var rows=db.queryForList("SELECT versao FROM ciclo_mensal WHERE id=? AND encerrado_em IS NULL FOR UPDATE",Long.class,id);
        if(rows.isEmpty() || rows.get(0)!=version) throw new ResponseStatusException(HttpStatus.CONFLICT,
            "O ciclo foi alterado ou encerrado. Atualiza a página.");
    }
    private void updated(long id,String action,String detail,String before,String after) {
        db.update("UPDATE ciclo_mensal SET versao=versao+1 WHERE id=?",id);
        Activity.record(db,"Ciclos",action,id,detail,before,after);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String,String> create(@RequestBody @Valid NewCycle input,Principal principal) {
        var month=input.mes();
        if(month.getYear()<1001 || month.getYear()>9998) throw invalid("Mês inválido.");
        long creator=users.findByEmail(principal.getName()).orElseThrow().getId();
        try {
            db.update("INSERT INTO ciclo_mensal(mes) VALUES (?)",month.atDay(1));
        } catch(DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Já existe um ciclo para este mês.");
        }
        long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
        for(int i=1;i<=STAGES.size();i++) {
            db.update("INSERT INTO etapa_ciclo(ciclo_id,ordem,titulo,responsavel_id,prazo) VALUES(?,?,?,?,?)",
                id,i,STAGES.get(i-1),creator,month.atDay(i*month.lengthOfMonth()/STAGES.size()));
        }
        Activity.record(db,"Ciclos","Ciclo criado",id,month.toString(),null,null);
        return Map.of("id",Long.toString(id));
    }

    private Long source(String sql,Long id) {
        return db.queryForList(sql,Long.class,id).stream().findFirst()
            .orElseThrow(()->invalid("Seleciona um registo válido."));
    }

    @PutMapping("/{id}/origem")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void link(@PathVariable long id,@RequestBody @Valid Links input) {
        lock(id,input.versao());
        Long plan=input.planoId(), forecast=input.previsaoId(), lot=input.loteId(), meeting=input.reuniaoId();
        if(plan!=null) forecast=source("""
            SELECT r.execucao_id FROM plano_publicado p JOIN revisao_cenario r ON r.id=p.revisao_id WHERE p.id=?
            """,plan);
        if(forecast!=null) lot=source("SELECT lote_historico_id FROM execucao_previsao WHERE id=? AND estado='CONCLUIDA'",forecast);
        if(lot!=null) source("SELECT id FROM lote WHERE id=? AND tipo='HISTORICO' AND estado='VALIDADO'",lot);
        if(meeting!=null && db.queryForList("""
                SELECT id FROM compromisso WHERE id=? AND categoria='REUNIAO' AND (plano_id IS NULL OR plano_id=?) FOR UPDATE
                """,meeting,plan).isEmpty()) throw invalid("Escolhe uma reunião sem plano ou do plano selecionado.");
        var before=db.queryForMap("SELECT lote_id,previsao_id,plano_id,reuniao_id FROM ciclo_mensal WHERE id=?",id);
        db.update("UPDATE ciclo_mensal SET lote_id=?,previsao_id=?,plano_id=?,reuniao_id=? WHERE id=?",lot,forecast,plan,meeting,id);
        updated(id,"Registos associados","Origem e reunião executiva",
            links(before.get("lote_id"),before.get("previsao_id"),before.get("plano_id"),before.get("reuniao_id")),
            links(lot,forecast,plan,meeting));
    }

    private String links(Object lot,Object forecast,Object plan,Object meeting) {
        return ("Lote "+lot+" · Previsão "+forecast+" · Plano "+plan+" · Reunião "+meeting).replace("null","por associar");
    }

    @PutMapping("/{id}/etapas/{order}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void edit(@PathVariable long id,@PathVariable int order,@RequestBody @Valid Edit input,Principal principal) {
        lock(id,input.versao());
        var user=users.findByEmail(principal.getName()).orElseThrow();
        var step=steps(id).stream().filter(s->s.ordem()==order).findFirst().orElseThrow(()->invalid("Etapa inválida."));
        boolean manager=user.getPapeis().contains(Papel.ADMIN) || user.getPapeis().contains(Papel.PLANEADOR);
        if(!manager && (!step.responsavelId().equals(user.getId().toString()) ||
                !input.responsavelId().equals(user.getId()) || !step.prazo().equals(input.prazo())))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if(input.prazo().getYear()<1001 || input.prazo().getYear()>9998) throw invalid("Prazo inválido.");
        if(db.queryForList(MeetingController.MEMBERS+" AND id=?",input.responsavelId()).isEmpty())
            throw invalid("Escolhe um membro ativo da equipa.");
        db.update("UPDATE etapa_ciclo SET responsavel_id=?,prazo=?,iniciada=?,nota=? WHERE ciclo_id=? AND ordem=?",
            input.responsavelId(),input.prazo(),input.iniciada(),input.nota().strip(),id,order);
        updated(id,"Etapa atualizada",step.titulo(),
            description(step.responsavelId(),step.prazo(),step.iniciada(),step.nota()),
            description(input.responsavelId(),input.prazo(),input.iniciada(),input.nota().strip()));
    }

    private String description(Object user,LocalDate date,boolean started,String note) {
        return "Responsável #"+user+" · "+date+(started?" · Iniciada":"")+(note.isEmpty()?"":" · "+note);
    }

    @PostMapping("/{id}/encerrar")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void close(@PathVariable long id,@RequestBody @Valid Version input,Principal principal) {
        lock(id,input.versao());
        db.queryForList("SELECT id FROM compromisso WHERE id=(SELECT reuniao_id FROM ciclo_mensal WHERE id=?) FOR UPDATE",id);
        var stages=steps(id);
        if(stages.size()!=STAGES.size() || stages.stream().anyMatch(s->!s.feita()))
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Conclui todas as etapas antes de encerrar o ciclo.");
        db.update("UPDATE ciclo_mensal SET encerrado_em=CURRENT_TIMESTAMP(6),encerrado_por=(SELECT id FROM utilizador WHERE email=?) WHERE id=?",
            principal.getName(),id);
        updated(id,"Ciclo encerrado","Todas as etapas concluídas","Em curso","Encerrado");
    }
}
