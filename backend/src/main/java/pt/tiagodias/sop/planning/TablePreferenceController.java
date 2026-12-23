package pt.tiagodias.sop.planning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import pt.tiagodias.sop.identity.UtilizadorRepository;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api/v1/preferencias/tabelas")
public class TablePreferenceController {
    private final JdbcTemplate db;
    private final UtilizadorRepository users;
    private final JsonMapper json;

    public TablePreferenceController(JdbcTemplate db, UtilizadorRepository users, JsonMapper json) {
        this.db = db;
        this.users = users;
        this.json = json;
    }

    private static final String TABLES = "products|lots|lotRows|calendarRows|campaignRows|forecastContext|lotRowsErrors|forecasts|forecastLines|diagnostics|backtests|backtestGroups|backtestCells|scenarios|comparison|revisions|revisionLines|audit|events|plans|planLines|assessments|assessmentCells|team|pendingRevisions|draftRevisions|returnedRevisions";
    private static final String MONTH = "|[1-9][0-9]{3}-(0[1-9]|1[0-2])";
    private static final String SORT = "|-?[a-z_]{1,48}";

    public record Filter(@NotBlank @Size(max=60) String nome, @NotNull @Size(max=160) String busca,
                         @NotNull @Pattern(regexp=MONTH) String desde, @NotNull @Pattern(regexp=MONTH) String ate,
                         @NotNull @Pattern(regexp="|ativo|inativo|todos") String estado,
                         @NotNull @Pattern(regexp=SORT) String ordem) {}

    public record Settings(@NotNull @Pattern(regexp=TABLES) String tabela,
                           @NotNull @Pattern(regexp="10|25|50|100") String tamanho,
                           @NotNull @Pattern(regexp=SORT) String ordem,
                           @NotNull @Size(max=40) List<@NotNull @Min(0) @Max(39) Integer> colunas,
                           @NotNull @Size(max=40) List<@NotNull @Min(0) @Max(39) Integer> ocultas,
                           @NotNull @Size(max=30) List<@NotNull @Valid Filter> filtros) {}

    private long user(Principal principal) {
        return users.findByEmail(principal.getName()).orElseThrow().getId();
    }

    @GetMapping
    public Map<String, Settings> read(Principal principal) {
        return db.query("SELECT tabela, configuracao FROM preferencia_tabela WHERE utilizador_id=?", rs -> {
            Map<String, Settings> result = new LinkedHashMap<>();
            while (rs.next()) result.put(rs.getString(1), json.readValue(rs.getString(2), Settings.class));
            return result;
        }, user(principal));
    }

    @PutMapping
    public Settings save(Principal principal, @Valid @RequestBody Settings settings) {
        String data = json.writeValueAsString(settings);
        db.update("""
            INSERT INTO preferencia_tabela (utilizador_id, tabela, configuracao) VALUES (?,?,?)
            ON DUPLICATE KEY UPDATE configuracao=?
            """, user(principal), settings.tabela(), data, data);
        return settings;
    }
}
