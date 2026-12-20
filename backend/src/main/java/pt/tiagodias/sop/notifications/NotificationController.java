package pt.tiagodias.sop.notifications;

import java.security.Principal;
import java.time.Instant;
import java.time.LocalDate;
import static pt.tiagodias.sop.planning.CalendarController.LISBON;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import pt.tiagodias.sop.identity.*;
import pt.tiagodias.sop.planning.CycleController;
import pt.tiagodias.sop.imports.ImportQueries;
import pt.tiagodias.sop.scenarios.ScenarioQueries;

@RestController
@RequestMapping("/api/v1/notificacoes")
public class NotificationController {
    private static final int PAGE_SIZE = 10;
    private final NamedParameterJdbcTemplate jdbc;
    private final UtilizadorRepository users;

    public NotificationController(NamedParameterJdbcTemplate jdbc, UtilizadorRepository users) {
        this.jdbc = jdbc;
        this.users = users;
    }

    public record Notice(String chave, String tipo, String referencia, String detalhe, Instant ocorridoEm, boolean lida, String reuniaoId) {}
    public record Inbox(String utilizadorId, long naoLidas, List<Notice> items, boolean mais) {}
    public record Receipt(String utilizadorId, String chave, Boolean todas) {}

    private Utilizador account(Principal principal) {
        return users.findByEmail(principal.getName()).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    // One row per (event type, source id). Pending tasks disappear as soon as a decision is recorded.
    private String visible(Utilizador user) {
        var roles = user.getPapeis();
        var sources = new ArrayList<String>();
        sources.add("""
                SELECT 'PLANO' tipo, id referencia, publicado_em instante, CONCAT('Revisão #',revisao_id) detalhe
                FROM plano_publicado
                UNION ALL
                SELECT 'ANALISE', ai.avaliacao_id, ai.gerado_em, CONCAT('Plano #',a.plano_id)
                FROM analise_inteligente ai JOIN avaliacao a ON a.id=ai.avaliacao_id
                WHERE ai.criado_por=:user AND ai.estado='CONCLUIDA' AND ai.gerado_em IS NOT NULL
                """);
        if (roles.stream().anyMatch(role -> role!=Papel.CONSUMIDOR)) {
            sources.add("""
                    SELECT CASE WHEN prazo<:today THEN 'CICLOATRASO'
                        WHEN prazo<=DATE_ADD(:today,INTERVAL 7 DAY) THEN 'CICLOPRAZO' ELSE 'CICLO' END,
                        id,atualizado_em,CONCAT(DATE_FORMAT(prazo,'%d/%m/%Y'),' · ',titulo)
                    FROM (
                    """+CycleController.PROGRESS+") etapas WHERE responsavel_id=:user AND feita=0");
            sources.add("""
                    SELECT IF(dia<:today,'ATRASO','PRAZO'),id,atualizado_em,
                           CONCAT(DATE_FORMAT(dia,'%d/%m/%Y'),' · ',titulo)
                    FROM compromisso WHERE concluido=0 AND dia<=DATE_ADD(:today,INTERVAL 7 DAY)
                    UNION ALL
                    SELECT CASE WHEN prazo<:today THEN 'VENCIDA'
                           WHEN prazo<=DATE_ADD(:today,INTERVAL 7 DAY) THEN 'URGENTE' ELSE 'TAREFA' END,
                           id,atualizado_em,CONCAT(DATE_FORMAT(prazo,'%d/%m/%Y'),' · ',titulo)
                    FROM tarefa_reuniao WHERE responsavel_id=:user AND estado<>'CONCLUIDA'
                    """);
        }
        if (roles.contains(Papel.ADMIN) || roles.contains(Papel.PLANEADOR)) {
            sources.add("""
                    SELECT 'IMPORTACAO', id, importado_em, nome_ficheiro
                    FROM lote WHERE estado='REJEITADO' AND importado_por=:user
                    UNION ALL
                    SELECT 'DEVOLUCAO', r.id, r.decidido_em, c.nome
                    FROM revisao_cenario r JOIN cenario c ON c.id=r.cenario_id
                    WHERE r.estado='DEVOLVIDA' AND (r.criado_por=:user OR EXISTS (
                        SELECT 1 FROM evento_revisao e WHERE e.revisao_id=r.id AND e.tipo='SUBMISSAO' AND e.autor_id=:user))
                    """);
        }
        if (roles.contains(Papel.APROVADOR)) {
            sources.add("SELECT 'APROVACAO', id, submetido_em, nome FROM (" + ScenarioQueries.PENDING_FOR_APPROVER + ") pendentes");
        }
        return " FROM (" + String.join(" UNION ALL ", sources) + ") n ";
    }

    private static final String KEY = "CONCAT(n.tipo,'-',n.referencia)";
    private static final String READS = " LEFT JOIN leitura_notificacao l ON l.utilizador_id=:user AND l.chave=" + KEY;

    @GetMapping
    @Transactional(readOnly = true)
    public Inbox list(Principal principal, @RequestParam(defaultValue="false") boolean resumo,
                      @RequestParam(defaultValue="false") boolean naoLidas, @RequestParam(defaultValue="0") int page) {
        if (page < 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var user = account(principal);
        var params = Map.of("user", user.getId(), "today", LocalDate.now(LISBON), "offset", (long) page * PAGE_SIZE);
        String from = visible(user) + READS;
        String unread = " WHERE l.chave IS NULL";
        long count = jdbc.queryForObject("SELECT COUNT(*)" + from + unread, params, Long.class);
        String id = user.getId().toString();
        if (resumo) return new Inbox(id, count, List.of(), false);
        var rows = jdbc.query("SELECT " + KEY + """
                 AS chave,n.*,l.chave IS NOT NULL lida,
                CASE WHEN n.tipo LIKE 'CICLO%' THEN
                   (SELECT ciclo_id FROM etapa_ciclo WHERE id=n.referencia) END ciclo_id,
                CASE WHEN n.tipo IN ('TAREFA','URGENTE','VENCIDA') THEN
                   (SELECT reuniao_id FROM tarefa_reuniao WHERE id=n.referencia)
                WHEN n.tipo IN ('PRAZO','ATRASO') THEN
                   (SELECT id FROM compromisso WHERE id=n.referencia AND categoria='REUNIAO') END reuniao_id
                """ + from +
                (naoLidas ? unread : "") + " ORDER BY n.instante DESC,n.referencia DESC,n.tipo LIMIT " +
                (PAGE_SIZE + 1) + " OFFSET :offset", params,
                (rs, i) -> new Notice(rs.getString("chave"), rs.getString("tipo"), rs.getString(rs.getObject("ciclo_id")==null?"referencia":"ciclo_id"),
                        rs.getString("detalhe"), ImportQueries.instant(rs,"instante"), rs.getBoolean("lida"),rs.getString("reuniao_id")));
        return new Inbox(id, count, rows.subList(0, Math.min(PAGE_SIZE, rows.size())), rows.size() > PAGE_SIZE);
    }

    @PostMapping("/leituras")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void markRead(Principal principal, @RequestBody Receipt receipt) {
        var user = account(principal);
        // Reject stale tabs after another account logs in. Only the session identifies the recipient.
        if (!user.getId().toString().equals(receipt.utilizadorId())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        boolean all = Boolean.TRUE.equals(receipt.todas());
        if (all ? receipt.chave() != null : receipt.chave() == null || !receipt.chave().matches("[A-Z]+-[1-9][0-9]{0,18}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var params = new HashMap<String,Object>();
        params.put("user", user.getId());
        params.put("key", receipt.chave());
        params.put("today", LocalDate.now(LISBON));
        // Selecting from the same authorized feed prevents forged receipts for private or future events.
        jdbc.update("INSERT INTO leitura_notificacao (utilizador_id,chave) SELECT :user," + KEY + visible(user)
                + (all ? "" : " WHERE " + KEY + "=:key")
                + " ON DUPLICATE KEY UPDATE lida_em=leitura_notificacao.lida_em", params);
    }
}
