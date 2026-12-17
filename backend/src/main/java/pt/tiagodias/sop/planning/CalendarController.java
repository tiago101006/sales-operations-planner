package pt.tiagodias.sop.planning;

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
                        @NotNull @PositiveOrZero Long versao) {}
    public record Task(String id, String titulo, LocalDate dia, String hora, Category categoria, String responsavel,
                       String notas, boolean concluido, long versao) {}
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
                    rs.getBoolean("concluido"),rs.getLong("versao")),start,end,today.plusDays(7)) : List.of();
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
        return new CalendarData(today,month,tasks,events);
    }

    private static LocalDateTime utc(LocalDate day) {
        return day.atStartOfDay(LISBON).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void add(@Valid @RequestBody Input input, Principal principal) {
        validateDate(input.dia());
        db.update("INSERT INTO compromisso(titulo,dia,hora,categoria,responsavel,notas,concluido,criado_por) VALUES (?,?,?,?,?,?,?,?)",
                input.titulo().strip(),input.dia(),input.hora(),input.categoria().name(),input.responsavel().strip(),
                input.notas().strip(),input.concluido(),users.findByEmail(principal.getName()).orElseThrow().getId());
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void update(@PathVariable long id,@Valid @RequestBody Input input) {
        validateDate(input.dia());
        check(db.update("""
                UPDATE compromisso SET titulo=?,dia=?,hora=?,categoria=?,responsavel=?,notas=?,concluido=?,versao=versao+1
                WHERE id=? AND versao=?
                """,input.titulo().strip(),input.dia(),input.hora(),input.categoria().name(),input.responsavel().strip(),
                input.notas().strip(),input.concluido(),id,input.versao()));
        db.update("DELETE FROM leitura_notificacao WHERE chave IN (?,?)","PRAZO-"+id,"ATRASO-"+id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable long id,@RequestParam long versao) {
        check(db.update("DELETE FROM compromisso WHERE id=? AND versao=?",id,versao));
    }

    private void check(int changes) {
        if (changes!=1) throw new ResponseStatusException(HttpStatus.CONFLICT,"Este compromisso mudou. Atualiza o calendário.");
    }
}
