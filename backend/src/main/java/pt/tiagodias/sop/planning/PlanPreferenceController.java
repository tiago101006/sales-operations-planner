package pt.tiagodias.sop.planning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.security.Principal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import pt.tiagodias.sop.identity.UtilizadorRepository;

@RestController
@RequestMapping("/api/v1/planos/preferencias")
public class PlanPreferenceController {
    private final JdbcTemplate db;
    private final UtilizadorRepository users;
    private final PlanQueries plans;

    public PlanPreferenceController(JdbcTemplate db, UtilizadorRepository users, PlanQueries plans) {
        this.db = db;
        this.users = users;
        this.plans = plans;
    }

    public record Preferences(String ultimo, String favorito) {}
    public enum Action { SELECIONAR, FAVORITO, REMOVER }
    public record Change(@NotNull Action acao, @NotNull @Positive Long planoId) {}

    private Preferences read(long user) {
        return db.query("SELECT ultimo_id, favorito_id FROM preferencia_plano WHERE utilizador_id=?",
                (rs,n) -> new Preferences(rs.getString(1), rs.getString(2)), user)
                .stream().findFirst().orElse(new Preferences(null, null));
    }

    @GetMapping
    public Preferences get(Principal principal) {
        return read(users.findByEmail(principal.getName()).orElseThrow().getId());
    }

    @PutMapping
    @Transactional
    public Preferences change(Principal principal, @Valid @RequestBody Change change) {
        long user = users.findByEmail(principal.getName()).orElseThrow().getId();
        long plan = change.planoId();
        plans.get(plan);
        switch (change.acao()) {
            case SELECIONAR -> db.update("""
                INSERT INTO preferencia_plano (utilizador_id, ultimo_id) VALUES (?, ?)
                ON DUPLICATE KEY UPDATE ultimo_id=?
                """, user, plan, plan);
            case FAVORITO -> db.update("""
                INSERT INTO preferencia_plano (utilizador_id, favorito_id) VALUES (?, ?)
                ON DUPLICATE KEY UPDATE favorito_id=?
                """, user, plan, plan);
            case REMOVER -> db.update("""
                UPDATE preferencia_plano SET favorito_id=NULL WHERE utilizador_id=? AND favorito_id=?
                """, user, plan);
        }
        return read(user);
    }
}
