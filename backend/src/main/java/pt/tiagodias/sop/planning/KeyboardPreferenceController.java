package pt.tiagodias.sop.planning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.security.Principal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import pt.tiagodias.sop.identity.UtilizadorRepository;

@RestController
@RequestMapping("/api/v1/preferencias/teclado")
public class KeyboardPreferenceController {
    private final JdbcTemplate db;
    private final UtilizadorRepository users;

    public KeyboardPreferenceController(JdbcTemplate db, UtilizadorRepository users) {
        this.db = db;
        this.users = users;
    }

    public record Preference(@NotNull Boolean ativos) {}

    private long user(Principal principal) {
        return users.findByEmail(principal.getName()).orElseThrow().getId();
    }

    @GetMapping
    public Preference read(Principal principal) {
        return db.query("SELECT atalhos_ativos FROM preferencia_teclado WHERE utilizador_id=?",
            (rs, i) -> new Preference(rs.getBoolean(1)), user(principal))
            .stream().findFirst().orElseGet(() -> new Preference(true));
    }

    @PutMapping
    public Preference save(Principal principal, @Valid @RequestBody Preference preference) {
        db.update("""
            INSERT INTO preferencia_teclado (utilizador_id, atalhos_ativos) VALUES (?,?)
            ON DUPLICATE KEY UPDATE atalhos_ativos=?
            """, user(principal), preference.ativos(), preference.ativos());
        return preference;
    }
}
