package pt.tiagodias.sop.planning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import pt.tiagodias.sop.identity.UtilizadorRepository;

@RestController
@RequestMapping("/api/v1/preferencias/visao")
public class OverviewPreferenceController {
    private final JdbcTemplate db;
    private final UtilizadorRepository users;
    private static final String KEY = "[a-z][a-z0-9-]{0,31}";

    public OverviewPreferenceController(JdbcTemplate db, UtilizadorRepository users) {
        this.db = db;
        this.users = users;
    }

    public record Layout(
        @NotNull @Size(max=24) List<@NotNull @Pattern(regexp=KEY) String> ordem,
        @NotNull @Size(max=24) List<@NotNull @Pattern(regexp=KEY) String> ocultos,
        @NotNull @Size(max=24) List<@NotNull @Pattern(regexp=KEY) String> indicadoresOcultos,
        @NotNull @Size(max=6) List<@NotNull @Pattern(regexp=KEY) String> atalhos
    ) {}

    private long user(Principal principal) {
        return users.findByEmail(principal.getName()).orElseThrow().getId();
    }

    private static List<String> keys(String value) {
        return value.isEmpty() ? List.of() : List.of(value.split(","));
    }

    @GetMapping
    public Layout read(Principal principal) {
        return db.query("""
            SELECT ordem, ocultos, indicadores_ocultos, atalhos
            FROM preferencia_visao WHERE utilizador_id=?
            """, (rs,n) -> new Layout(keys(rs.getString(1)), keys(rs.getString(2)),
                keys(rs.getString(3)), keys(rs.getString(4))), user(principal))
            .stream().findFirst().orElseGet(() -> new Layout(List.of(), List.of(), List.of(), List.of()));
    }

    @PutMapping
    public Layout save(Principal principal, @Valid @RequestBody Layout layout) {
        long id = user(principal);
        String order = String.join(",", layout.ordem());
        String hidden = String.join(",", layout.ocultos());
        String metrics = String.join(",", layout.indicadoresOcultos());
        String shortcuts = String.join(",", layout.atalhos());
        if (order.isEmpty() && hidden.isEmpty() && metrics.isEmpty() && shortcuts.isEmpty()) {
            db.update("DELETE FROM preferencia_visao WHERE utilizador_id=?", id);
        } else {
            db.update("""
                INSERT INTO preferencia_visao (utilizador_id, ordem, ocultos, indicadores_ocultos, atalhos)
                VALUES (?,?,?,?,?)
                ON DUPLICATE KEY UPDATE ordem=?, ocultos=?, indicadores_ocultos=?, atalhos=?
                """, id, order, hidden, metrics, shortcuts, order, hidden, metrics, shortcuts);
        }
        return layout;
    }
}
