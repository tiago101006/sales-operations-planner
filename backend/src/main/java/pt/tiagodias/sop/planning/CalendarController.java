package pt.tiagodias.sop.planning;

import pt.tiagodias.sop.audit.Activity;
import java.security.Principal;
import java.time.*;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.identity.*;
import pt.tiagodias.sop.imports.ImportQueries;

@RestController
@RequestMapping("/api/v1/agenda")
@Transactional
public class CalendarController {
    public static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");
    private final JdbcTemplate db;
    private final UtilizadorRepository users;

    public CalendarController(JdbcTemplate db, UtilizadorRepository users) {
        this.db=db;
        this.users=users;
    }

    public enum Category { REUNIAO, PRAZO, ENTREGA, CAMPANHA, REVISAO }
    public record Input(@NotBlank @Size(max=120) String titulo, @NotNull LocalDate dia, @Pattern(regexp="([01][0-9]|2[0-3]):[0-5][0-9]") String hora,
                        @NotNull Category categoria, @NotNull @Size(max=100) String responsavel,
                        @NotNull @Size(max=1000) String notas, @NotNull Boolean concluido,
                        @NotNull @PositiveOrZero Long versao, @Positive Long planoId,
                        @Size(max=6000) String ordem) {}
    public record Task(String id, String titulo, LocalDate dia, String hora, Category categoria, String responsavel,
                       String notas, boolean concluido, long versao, String planoId, String ordem) {}
    public record Milestone(String id, String categoria, String titulo, LocalDate dia, String hora) {}
    public record CalendarData(LocalDate hoje, YearMonth mes, List<Task> tarefas, List<Milestone> eventos) {}

    private static void validateDate(LocalDate date) {
        if (date.getYear()<1001 || date.getYear()>9998)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Data inválida.");
    }

    @GetMapping
    @Transactional(readOnly=true)
    public CalendarData read(@RequestParam(required=false) LocalDate dia, Principal principal) {
        LocalDate today=LocalDate.now(LISBON);
        if (dia!=null) validateDate(dia);
        YearMonth month=YearMonth.from(dia==null ? today : dia);
        LocalDate start=month.atDay(1), end=start.plusMonths(1);
        var roles=users.findByEmail(principal.getName()).orElseThrow().getPapeis();
        boolean internal=roles.stream().anyMatch(r -> r!=Papel.CONSUMIDOR);
        List<Task> tasks=internal ? db.query("""
                SELECT * FROM compromisso WHERE (dia>=? AND dia<?) OR (concluido=0 AND dia<=?)
                ORDER BY dia,hora,id
                """,(rs,n)->new Task(rs.getString("id"),rs.getString("titulo"),rs.getObject("dia",LocalDate.class),
                    rs.getTime("hora")==null ? null : rs.getString("hora").substring(0,5),
                    Category.valueOf(rs.getString("categoria")),rs.getString("responsavel"),rs.getString("notas"),
                    rs.getBoolean("concluido"),rs.getLong("versao"),rs.getString("plano_id"),rs.getString("ordem_trabalhos")),start,end,today.plusDays(7)) : List.of();
        String sources="""
                SELECT id,'PLANO' categoria,CONCAT('Plano #',id,' publicado') titulo,publicado_em instante FROM plano_publicado
                UNION ALL SELECT id,'AVALIACAO',CONCAT('Avaliação do plano #',plano_id),criado_em FROM avaliacao
                """;
        if (internal) sources+="""
                UNION ALL SELECT id,'LOTE',nome_ficheiro,importado_em FROM lote
                UNION ALL SELECT id,'PREVISAO',CONCAT('Previsão #',id),criado_em FROM execucao_previsao
                UNION ALL SELECT r.id,'CENARIO',CONCAT(c.nome,' · revisão #',r.id),r.criado_em
                    FROM revisao_cenario r JOIN cenario c ON c.id=r.cenario_id
                UNION ALL SELECT revisao_id,'DECISAO',CONCAT('Revisão #',revisao_id,
                    CASE tipo WHEN 'SUBMISSAO' THEN ' submetida' WHEN 'APROVACAO' THEN ' aprovada' ELSE ' devolvida' END),
                    ocorrido_em FROM evento_revisao WHERE tipo IN ('SUBMISSAO','APROVACAO','DEVOLUCAO')
                """;
        var events=db.query("SELECT * FROM ("+sources+") e WHERE instante>=? AND instante<? ORDER BY instante,id",
            (rs,n)->{
                var time=ImportQueries.instant(rs,"instante").atZone(LISBON);
                return new Milestone(rs.getString("id"),rs.getString("categoria"),rs.getString("titulo"),
                        time.toLocalDate(),time.toLocalTime().toString().substring(0,5));
            },utc(start),utc(end));
        if (internal) events.addAll(db.query("""
                SELECT t.*,u.nome FROM tarefa_reuniao t JOIN utilizador u ON u.id=t.responsavel_id
                WHERE prazo>=? AND prazo<? ORDER BY prioridade,id
                """,(rs,n)->new Milestone(rs.getString("reuniao_id"),"TAREFA",
                ("CONCLUIDA".equals(rs.getString("estado")) ? "Concluída · " : "") + rs.getString("nome")+" · "+rs.getString("titulo"),
                rs.getObject("prazo",LocalDate.class),null),start,end));
        if (internal) events.addAll(db.query("SELECT s.*,u.nome FROM ("+CycleController.PROGRESS+"""
                ) s JOIN utilizador u ON u.id=s.responsavel_id WHERE prazo>=? AND prazo<? ORDER BY ordem
                """,(rs,n)->new Milestone(rs.getString("ciclo_id"),"CICLO",
                (rs.getBoolean("feita") ? "Concluída · " : "")+rs.getString("titulo")+" · "+rs.getString("nome"),
                rs.getObject("prazo",LocalDate.class),null),start,end));
        return new CalendarData(today,month,tasks,events);
    }

    private static LocalDateTime utc(LocalDate day) {
        return day.atStartOfDay(LISBON).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
    }

    private void validate(Input input) {
        validateDate(input.dia());
        if (input.categoria()!=Category.REUNIAO && (input.planoId()!=null || input.ordem()!=null))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"A agenda só se aplica a reuniões.");
        if (input.planoId()!=null && db.queryForObject("SELECT COUNT(*) FROM plano_publicado WHERE id=?",Integer.class,input.planoId())==0)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Plano inexistente.");
    }

    private void protectHistory(long id, Input next) {
        var current=db.queryForList("SELECT plano_id FROM compromisso WHERE id=? AND categoria='REUNIAO' FOR UPDATE",Long.class,id);
        if (current.isEmpty()) return;
        if (next!=null && next.categoria()==Category.REUNIAO && Objects.equals(current.get(0),next.planoId())) {
            if (db.queryForObject("SELECT COUNT(*) FROM tarefa_reuniao WHERE reuniao_id=? AND prazo<?",Integer.class,id,next.dia())>0)
                throw new ResponseStatusException(HttpStatus.CONFLICT,"A data da reunião é posterior ao prazo de uma tarefa.");
            return;
        }
        if (db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM decisao_reuniao WHERE reuniao_id=?)
                    OR EXISTS(SELECT 1 FROM tarefa_reuniao WHERE reuniao_id=?)
                """,Boolean.class,id,id))
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Esta reunião tem decisões ou tarefas. Mantém o tipo e o plano para preservar o histórico.");
    }

    private String calendarEntry(long id) {
        return db.queryForList("""
                SELECT CONCAT(titulo,' · ',DATE_FORMAT(dia,'%d/%m/%Y'),IFNULL(TIME_FORMAT(hora,' %H:%i'),''),
                  ' · ',responsavel,' · ',IF(concluido,'Concluído','Em aberto'),' · ',notas,IFNULL(CONCAT(' · ',ordem_trabalhos),''))
                FROM compromisso WHERE id=?
                """,String.class,id).stream().findFirst().orElse(null);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void add(@Valid @RequestBody Input input, Principal principal) {
        validate(input);
        db.update("INSERT INTO compromisso(titulo,dia,hora,categoria,responsavel,notas,concluido,criado_por,plano_id,ordem_trabalhos) VALUES (?,?,?,?,?,?,?,?,?,?)",
                input.titulo().strip(),input.dia(),input.hora(),input.categoria().name(),input.responsavel().strip(),
                input.notas().strip(),input.concluido(),users.findByEmail(principal.getName()).orElseThrow().getId(),input.planoId(),input.ordem());
        long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
        Activity.record(db,"Calendário","Compromisso criado",id,input.titulo(),null,calendarEntry(id));
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void update(@PathVariable long id,@Valid @RequestBody Input input) {
        validate(input);
        protectHistory(id,input);
        String before=calendarEntry(id);
        check(db.update("""
                UPDATE compromisso SET titulo=?,dia=?,hora=?,categoria=?,responsavel=?,notas=?,concluido=?,plano_id=?,ordem_trabalhos=?,versao=versao+1
                WHERE id=? AND versao=?
                """,input.titulo().strip(),input.dia(),input.hora(),input.categoria().name(),input.responsavel().strip(),
                input.notas().strip(),input.concluido(),input.planoId(),input.ordem(),id,input.versao()));
        Activity.record(db,"Calendário","Compromisso atualizado",id,input.titulo(),before,calendarEntry(id));
        db.update("DELETE FROM leitura_notificacao WHERE chave IN (?,?)","PRAZO-"+id,"ATRASO-"+id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable long id,@RequestParam long versao) {
        protectHistory(id,null);
        String before=calendarEntry(id);
        check(db.update("DELETE FROM compromisso WHERE id=? AND versao=?",id,versao));
        Activity.record(db,"Calendário","Compromisso eliminado",id,"Compromisso #"+id,before,null);
    }

    private void check(int changes) {
        if (changes!=1) throw new ResponseStatusException(HttpStatus.CONFLICT,"Este compromisso mudou. Atualiza o calendário.");
    }
}
