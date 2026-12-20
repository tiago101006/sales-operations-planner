package pt.tiagodias.sop.planning;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Short, read-only projections for the global search. Never load product photos or plan lines. */
@RestController
public class GlobalSearchController {
    private static final Set<String> INTERNAL = Set.of("ROLE_ADMIN", "ROLE_PLANEADOR", "ROLE_COMERCIAL", "ROLE_APROVADOR");
    private static final Set<String> TYPES = Set.of("todos", "produtos", "planos", "previsoes", "cenarios");
    private final JdbcTemplate db;

    public GlobalSearchController(JdbcTemplate db) { this.db = db; }

    public record Group(List<?> items, boolean mais) {}
    public record Product(String id, String codigo, String nome, String unidade, boolean ativo) {}
    public record Plan(String id, String revisaoId, String periodoInicio, String periodoFim) {}
    public record Forecast(String id, String metodo, String tipoSerie, String ultimoPeriodoTreino, int horizonteMeses) {}
    public record Scenario(String id, String nome, String tipo, String execucaoId) {}

    @GetMapping("/api/v1/pesquisa")
    @Transactional(readOnly = true)
    public Map<String, Group> search(@RequestParam(defaultValue = "") String texto,
                                     @RequestParam(defaultValue = "todos") String tipo,
                                     @RequestParam(defaultValue = "0") int page, Authentication user) {
        boolean all = tipo.equals("todos");
        if (!TYPES.contains(tipo) || texto.length() > 160 || page < 0 || (all && page != 0))
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Verifica a pesquisa e a página pedida.");
        boolean internal = user.getAuthorities().stream().anyMatch(a -> INTERNAL.contains(a.getAuthority()));
        if (!internal && (tipo.equals("previsoes") || tipo.equals("cenarios")))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Este perfil não tem acesso a estes registos.");

        var results = new LinkedHashMap<String, Group>();
        var term = texto.strip();
        if (all && term.isEmpty()) return results;
        var query = new Query(term, all ? 4 : 20, page);
        if (all || tipo.equals("produtos")) {
            results.put("produtos", find(query,
                    "SELECT id, codigo, nome, unidade, ativo FROM produto",
                    "CONCAT_WS(' ',codigo,nome)", "codigo", "ativo DESC,codigo,id",
                    (rs, i) -> new Product(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getBoolean(5))));
        }
        if (all || tipo.equals("planos")) {
            results.put("planos", plans(query));
        }
        if (internal && (all || tipo.equals("previsoes"))) {
            results.put("previsoes", find(query,
                    "SELECT id, metodo_pedido, tipo_serie, ultimo_periodo_treino, horizonte_meses FROM execucao_previsao",
                    "CONCAT_WS(' ',id,REPLACE(metodo_pedido,'_',' '),tipo_serie,LEFT(ultimo_periodo_treino,7))",
                    "CAST(id AS CHAR)", "id DESC",
                    (rs, i) -> new Forecast(rs.getString(1), rs.getString(2), rs.getString(3),
                            rs.getString(4).substring(0,7), rs.getInt(5))));
        }
        if (internal && (all || tipo.equals("cenarios"))) {
            results.put("cenarios", find(query, "SELECT id, nome, tipo, execucao_id FROM cenario",
                    "CONCAT_WS(' ',id,nome,tipo)", "nome", "id DESC",
                    (rs, i) -> new Scenario(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4))));
        }
        return results;
    }

    private record Query(String term, int size, int page) {}

    private Group plans(Query query) {
        var source = """
                SELECT p.id, p.revisao_id, p.publicado_em,
                    (SELECT MIN(l.periodo) FROM linha_plano l WHERE l.plano_id=p.id) inicio,
                    (SELECT MAX(l.periodo) FROM linha_plano l WHERE l.plano_id=p.id) fim
                """ + PlanQueries.PUBLISHED_FROM;
        RowMapper<Plan> mapper = (rs, i) -> new Plan(rs.getString(1), rs.getString(2),
                rs.getString("inicio").substring(0,7), rs.getString("fim").substring(0,7));
        if (query.term().matches("[0-9]{4}(-(?:0[1-9]|1[0-2]))?")) {
            // Match any month in the plan, even when it is neither the start nor the end.
            var period = query.term();
            var first = period.length() == 4 ? period + "-01" : period;
            var last = period.length() == 4 ? period + "-12" : period;
            var sql = new StringBuilder(source).append("""
                    WHERE EXISTS (SELECT 1 FROM linha_plano l WHERE l.plano_id=p.id AND l.periodo BETWEEN ? AND ?)
                    ORDER BY p.publicado_em DESC,p.id DESC
                    """);
            return page(query,sql,new ArrayList<>(List.of(first+"-01",last+"-01")),mapper);
        }
        return find(query,source,"CAST(id AS CHAR)","CAST(id AS CHAR)","publicado_em DESC,id DESC",mapper);
    }

    // Only the fixed projections above provide SQL. Use the same collation as the table filters.
    private Group find(Query query, String source, String fields, String key, String order, RowMapper<?> mapper) {
        var sql = new StringBuilder("SELECT * FROM (").append(source).append(") s");
        var args = new ArrayList<Object>();
        String term = query.term();
        if (term.matches("#[0-9]+")) {
            sql.append(" WHERE CAST(id AS CHAR)=? ORDER BY ");
            args.add(term.substring(1));
        } else if (!term.isBlank()) {
            sql.append(" WHERE ");
            for (String word : term.split("\\s+", 8)) {
                if (!args.isEmpty()) sql.append(" AND ");
                sql.append("CONVERT(").append(fields).append(" USING utf8mb4) COLLATE utf8mb4_0900_ai_ci")
                   .append(" LIKE CONVERT(? USING utf8mb4) COLLATE utf8mb4_0900_ai_ci ESCAPE '!'");
                args.add("%" + word.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%");
            }
            sql.append(" ORDER BY (CONVERT(").append(key).append(" USING utf8mb4) COLLATE utf8mb4_0900_ai_ci=?) DESC,");
            args.add(term);
        } else {
            sql.append(" ORDER BY ");
        }
        return page(query, sql.append(order), args, mapper);
    }

    private Group page(Query query, StringBuilder sql, List<Object> args, RowMapper<?> mapper) {
        sql.append(" LIMIT ? OFFSET ?");
        args.add(query.size() + 1);
        args.add((long)query.size() * query.page());
        var rows = db.query(sql.toString(), mapper, args.toArray());
        boolean more = rows.size() > query.size();
        return new Group(more ? rows.subList(0,query.size()) : rows, more);
    }
}
