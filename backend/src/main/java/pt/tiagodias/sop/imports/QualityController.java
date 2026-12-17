package pt.tiagodias.sop.imports;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/lotes")
public class QualityController {
    private final ImportQueries lots;
    private final JdbcTemplate jdbc;

    public QualityController(ImportQueries lots, JdbcTemplate jdbc) {
        this.lots = lots;
        this.jdbc = jdbc;
    }

    record Product(String codigo, String nome, String unidade) {}
    record Outlier(String periodo, BigDecimal quantidade) {}
    record Result(Product produto, double indice, int registos, List<String> lacunas, List<Outlier> atipicos,
                  boolean mediaMovel, boolean ets, BigDecimal mediana) {}
    record Month(String periodo, double indice, double cobertura) {}
    record Report(String serie, List<Month> evolucao, List<Result> produtos) {}

    @GetMapping("/{id}/qualidade")
    public List<Report> quality(@PathVariable long id) {
        var lot = lots.get(id);
        if (!"HISTORICO".equals(lot.tipo()) || !"VALIDADO".equals(lot.estado()))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Escolhe um histórico validado.");
        var series = new TreeMap<String, Map<Product, NavigableMap<YearMonth, BigDecimal>>>(Comparator.reverseOrder());
        jdbc.query("""
            SELECT p.codigo,p.nome,p.unidade,o.tipo,o.periodo,o.quantidade
            FROM observacao o JOIN produto p ON p.id=o.produto_id WHERE o.lote_id=?
            """, rs -> {
                var product = new Product(rs.getString(1), rs.getString(2), rs.getString(3));
                series.computeIfAbsent(rs.getString(4), k -> new LinkedHashMap<>())
                    .computeIfAbsent(product, k -> new TreeMap<>())
                    .put(YearMonth.from(rs.getDate(5).toLocalDate()), rs.getBigDecimal(6));
            }, id);
        return series.entrySet().stream().map(e -> analyse(e.getKey(), e.getValue())).toList();
    }

    static Report analyse(String type, Map<Product, NavigableMap<YearMonth, BigDecimal>> products) {
        var end = products.values().stream().map(NavigableMap::lastKey).max(Comparator.naturalOrder()).orElseThrow();
        var start = products.values().stream().map(NavigableMap::firstKey).min(Comparator.naturalOrder()).orElseThrow();
        if (start.isBefore(end.minusMonths(23))) start = end.minusMonths(23);
        var trend = new ArrayList<Month>();
        var results = new ArrayList<Result>();
        // Recompute each month using only the observations up to that month.
        for (var month = start; !month.isAfter(end); month = month.plusMonths(1)) {
            double scores = 0;
            int active = 0, observed = 0;
            for (var entry : products.entrySet()) {
                var history = entry.getValue();
                if (history.firstKey().isAfter(month)) continue;
                var first = history.firstKey().isAfter(start) ? history.firstKey() : start;
                var result = assess(entry.getKey(), history, first, month);
                scores += result.indice();
                active++;
                if (history.containsKey(month)) observed++;
                if (month.equals(end)) results.add(result);
            }
            trend.add(new Month(month.toString(), scores / active, 100.0 * observed / active));
        }
        results.sort(Comparator.comparingDouble(Result::indice).thenComparing(r -> r.produto().codigo()));
        return new Report(type, trend, results);
    }

    private static BigDecimal median(List<BigDecimal> values) {
        int n = values.size();
        return values.get((n-1)/2).add(values.get(n/2)).divide(BigDecimal.valueOf(2));
    }

    private static Result assess(Product product, NavigableMap<YearMonth, BigDecimal> history, YearMonth start, YearMonth end) {
        var window = history.subMap(start, true, end, true);
        var gaps = new ArrayList<String>();
        for (var m = start; !m.isAfter(end); m = m.plusMonths(1))
            if (!window.containsKey(m)) gaps.add(m.toString());
        var values = window.values().stream().sorted().toList();
        int n = values.size();
        var unusual = new ArrayList<Outlier>();
        if (n >= 8) {
            var q1 = median(values.subList(0, n/2));
            var q3 = median(values.subList((n+1)/2, n));
            var margin = q3.subtract(q1).multiply(new BigDecimal("1.5"));
            var low = q1.subtract(margin);
            var high = q3.add(margin);
            window.forEach((month, value) -> {
                if (value.compareTo(low) < 0 || value.compareTo(high) > 0)
                    unusual.add(new Outlier(month.toString(), value));
            });
        }
        boolean moving = window.containsKey(end) && window.containsKey(end.minusMonths(1)) && window.containsKey(end.minusMonths(2));
        boolean ets = n >= 6 && n == java.time.temporal.ChronoUnit.MONTHS.between(window.firstKey(), end)+1;
        double score = 60.0*n/(n+gaps.size()) + (n==0 ? 0 : 20.0*(n-unusual.size())/n)
                + (moving ? 10 : 0) + (ets ? 10 : 0);
        return new Result(product, score, n, gaps, unusual, moving, ets, n==0 ? null : median(values));
    }
}
