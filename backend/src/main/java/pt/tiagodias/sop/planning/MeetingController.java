package pt.tiagodias.sop.planning;

import pt.tiagodias.sop.audit.Activity;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.security.Principal;
import java.time.*;
import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.identity.*;
import pt.tiagodias.sop.imports.ImportQueries;
import pt.tiagodias.sop.reports.MeetingPdf;
import static pt.tiagodias.sop.planning.CalendarController.LISBON;

@RestController
@RequestMapping("/api/v1/reunioes")
@Transactional(readOnly=true)
public class MeetingController {
    private final JdbcTemplate db;
    private final UtilizadorRepository users;

    public MeetingController(JdbcTemplate db, UtilizadorRepository users) {
        this.db=db;
        this.users=users;
    }

    public enum Priority { ALTA, NORMAL, BAIXA }
    public enum State { PENDENTE, EM_CURSO, CONCLUIDA }
    public record Member(String id, String nome) {}
    public record Decision(String id, String texto, String autor, Instant criadoEm) {}
    public record Action(String id, String titulo, String decisaoId, String responsavelId, String responsavel,
                         LocalDate prazo, Priority prioridade, State estado, long versao) {}
    public record Meeting(String id, String titulo, LocalDate dia, String hora, String responsavel,
                          String notas, String planoId, String ordem, boolean concluido, long versao) {}
    public record Detail(Meeting reuniao, List<Decision> decisoes, List<Action> tarefas, LocalDate hoje) {}
    public record Summary(String id, String titulo, LocalDate dia, boolean concluido, int decisoes, int abertas, int atrasadas) {}
    public record DecisionInput(@NotBlank @Size(max=1500) String texto, @NotNull @PositiveOrZero Long versao) {}
    public record ActionInput(@NotBlank @Size(max=250) String titulo, @Positive Long decisaoId,
                              @NotNull @Positive Long responsavelId, @NotNull LocalDate prazo,
                              @NotNull Priority prioridade, @NotNull @PositiveOrZero Long versao) {}
    public record Progress(@NotNull State estado, @NotNull @PositiveOrZero Long versao) {}

    private static final String MEMBERS = """
            SELECT id,nome FROM utilizador u WHERE ativo=1 AND EXISTS
            (SELECT 1 FROM utilizador_papel p WHERE p.utilizador_id=u.id AND p.papel<>'CONSUMIDOR')
            """;

    @GetMapping("/equipa")
    public List<Member> team() {
        return db.query(MEMBERS+" ORDER BY nome,id",(rs,i)->new Member(rs.getString("id"),rs.getString("nome")));
    }

    @GetMapping
    public List<Summary> history(@RequestParam(defaultValue="") String q,@RequestParam(defaultValue="0") int page) {
        if (page<0 || q.length()>150) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return db.query("""
                SELECT c.id,c.titulo,c.dia,c.concluido,
                  (SELECT COUNT(*) FROM decisao_reuniao d WHERE d.reuniao_id=c.id) decisoes,
                  (SELECT COUNT(*) FROM tarefa_reuniao t WHERE t.reuniao_id=c.id AND t.estado<>'CONCLUIDA') abertas,
                  (SELECT COUNT(*) FROM tarefa_reuniao t WHERE t.reuniao_id=c.id AND t.estado<>'CONCLUIDA' AND t.prazo<?) atrasadas
                FROM compromisso c WHERE c.categoria='REUNIAO' AND
                  (INSTR(c.titulo,?) OR EXISTS(SELECT 1 FROM decisao_reuniao d WHERE d.reuniao_id=c.id AND INSTR(d.texto,?))
                   OR EXISTS(SELECT 1 FROM tarefa_reuniao t WHERE t.reuniao_id=c.id AND INSTR(t.titulo,?)))
                ORDER BY c.dia DESC,c.hora DESC,c.id DESC LIMIT 11 OFFSET ?
                """,(rs,i)->new Summary(rs.getString("id"),rs.getString("titulo"),rs.getObject("dia",LocalDate.class),
                rs.getBoolean("concluido"),rs.getInt("decisoes"),rs.getInt("abertas"),rs.getInt("atrasadas")),
                LocalDate.now(LISBON),q,q,q,page*10L);
    }

    @GetMapping("/{id}")
    public Detail detail(@PathVariable long id) {
        var meeting=db.query("SELECT * FROM compromisso WHERE categoria='REUNIAO' AND id=?", (rs,i)->
                new Meeting(rs.getString("id"),rs.getString("titulo"),rs.getObject("dia",LocalDate.class),
                rs.getTime("hora")==null ? null : rs.getString("hora").substring(0,5),rs.getString("responsavel"),
                rs.getString("notas"),rs.getString("plano_id"),rs.getString("ordem_trabalhos"),
                rs.getBoolean("concluido"),rs.getLong("versao")),id).stream().findFirst()
                .orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Reunião não encontrada."));
        var decisions=db.query("""
                SELECT d.*,u.nome FROM decisao_reuniao d JOIN utilizador u ON u.id=d.autor_id
                WHERE reuniao_id=? ORDER BY d.id
                """,(rs,i)->new Decision(rs.getString("id"),rs.getString("texto"),rs.getString("nome"),
                ImportQueries.instant(rs,"criado_em")),id);
        var tasks=db.query("""
                SELECT t.*,u.nome FROM tarefa_reuniao t JOIN utilizador u ON u.id=t.responsavel_id
                WHERE reuniao_id=? ORDER BY t.estado='CONCLUIDA', prazo, prioridade, t.id
                """,(rs,i)->new Action(rs.getString("id"),rs.getString("titulo"),rs.getString("decisao_id"),
                rs.getString("responsavel_id"),rs.getString("nome"),rs.getObject("prazo",LocalDate.class),
                Priority.valueOf(rs.getString("prioridade")),State.valueOf(rs.getString("estado")),rs.getLong("versao")),id);
        return new Detail(meeting,decisions,tasks,LocalDate.now(LISBON));
    }

    @GetMapping("/{id}/ata.pdf")
    public ResponseEntity<byte[]> minutes(@PathVariable long id) throws IOException {
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"NexoPlan-ata-"+id+".pdf\"")
                .body(MeetingPdf.render(detail(id)));
    }

    private void lock(long id,long version) {
        if (db.update("""
                UPDATE compromisso SET versao=versao+1 WHERE id=? AND versao=? AND categoria='REUNIAO' AND concluido=0
                """,id,version)!=1)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"A reunião foi alterada ou concluída. Atualiza a página.");
    }

    @PostMapping("/{id}/decisoes")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void decide(@PathVariable long id,@Valid @RequestBody DecisionInput input,Principal principal) {
        lock(id,input.versao());
        db.update("INSERT INTO decisao_reuniao(reuniao_id,texto,autor_id) VALUES (?,?,?)",
                id,input.texto().strip(),users.findByEmail(principal.getName()).orElseThrow().getId());
    }

    @PostMapping("/{id}/tarefas")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void assign(@PathVariable long id,@Valid @RequestBody ActionInput input) {
        lock(id,input.versao());
        if (input.prazo().getYear()>9998 || input.prazo().isBefore(db.queryForObject("SELECT dia FROM compromisso WHERE id=?",LocalDate.class,id)))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"O prazo não pode ser anterior à reunião.");
        if (db.queryForList(MEMBERS+" AND id=?",input.responsavelId()).isEmpty())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Escolhe um membro ativo da equipa.");
        if (input.decisaoId()!=null && db.queryForList("SELECT id FROM decisao_reuniao WHERE reuniao_id=? AND id=?",id,input.decisaoId()).isEmpty())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"A decisão não pertence a esta reunião.");
        db.update("""
                INSERT INTO tarefa_reuniao(reuniao_id,titulo,decisao_id,responsavel_id,prazo,prioridade)
                VALUES (?,?,?,?,?,?)
                """,id,input.titulo().strip(),input.decisaoId(),input.responsavelId(),input.prazo(),input.prioridade().name());
        long task=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
        Activity.record(db,"Reuniões","Tarefa atribuída",id,"Tarefa #"+task+" · "+input.titulo(),null,
                "Responsável #"+input.responsavelId()+" · "+input.prazo()+" · "+input.prioridade().name());
    }

    @PutMapping("/{id}/tarefas/{task}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void progress(@PathVariable long id,@PathVariable long task,@Valid @RequestBody Progress input,Principal principal) {
        var user=users.findByEmail(principal.getName()).orElseThrow();
        boolean writer=user.getPapeis().contains(Papel.ADMIN) || user.getPapeis().contains(Papel.PLANEADOR);
        if (!writer && db.queryForList("SELECT id FROM tarefa_reuniao WHERE reuniao_id=? AND id=? AND responsavel_id=?",
                id,task,user.getId()).isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        String before=db.queryForList("SELECT estado FROM tarefa_reuniao WHERE id=? AND reuniao_id=? FOR UPDATE",
                String.class,task,id).stream().findFirst().orElse(null);
        if (db.update("UPDATE tarefa_reuniao SET estado=?,versao=versao+1 WHERE reuniao_id=? AND id=? AND versao=?",
                input.estado().name(),id,task,input.versao())!=1)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"A tarefa mudou. Atualiza a página.");
        Activity.record(db,"Reuniões","Estado da tarefa alterado",id,"Tarefa #"+task,before,input.estado().name());
        db.update("DELETE FROM leitura_notificacao WHERE chave IN (?,?,?)","TAREFA-"+task,"URGENTE-"+task,"VENCIDA-"+task);
    }
}
