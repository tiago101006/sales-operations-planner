package pt.tiagodias.sop.monitoring;

import java.util.*;
import tools.jackson.databind.json.JsonMapper;
import static pt.tiagodias.sop.monitoring.InsightDtos.*;

public final class InsightPrompt {
    public static final String VERSION = "monitoring-local-v7";
    public static final List<String> SECTION_KEYS=List.of("resumo","precisao","operacao","acoes");
    public static final List<String> SECTIONS=List.of("Resumo do plano","Precisão dos ajustes",
            "Resultados operacionais","Próximos passos");
    private InsightPrompt() {}
    public static final String SYSTEM = """
            Ordena as ações elegíveis por utilidade para a equipa.
            Considera a cobertura da avaliação e quantos produtos são afetados por cada ação.
            Prioriza limitações que impedem interpretar resultados, depois as verificações dos resultados conhecidos.
            Devolve só um objeto JSON com a chave prioridades e todos os IDs, cada um uma vez.
            """;

    public static String evidence(Snapshot snapshot, List<GroundedInsightReport.Recommendation> catalog, JsonMapper json) {
        var products = snapshot.produtos();
        var coverage = Map.of(
                "produtos", products.size(),
                "celulas", products.stream().mapToInt(p -> p.precisao().metricas().candidatos()).sum(),
                "paresMAE", products.stream().mapToInt(p -> p.precisao().metricas().paresMae()).sum(),
                "paresMAPE", products.stream().mapToInt(p -> p.precisao().metricas().paresMape()).sum(),
                "registosOperacionais", products.stream().mapToInt(p -> p.operacao().registosConhecidos()).sum()
        );
        var actions = catalog.stream().map(recommendation -> Map.of(
                "id", recommendation.id(),
                "titulo", recommendation.titulo(),
                "produtosAfetados", recommendation.produtosAfetados()
        )).toList();
        return json.writeValueAsString(Map.of("cobertura", coverage, "acoesElegiveis", actions));
    }

    public static Map<String, Object> schema(List<GroundedInsightReport.Recommendation> catalog) {
        var ids=catalog.stream().map(GroundedInsightReport.Recommendation::id).toList();
        var priorities=Map.of("type","array","items",Map.of("type","string","enum",ids),
                "minItems",ids.size(),"maxItems",ids.size(),"uniqueItems",true);
        return Map.of("type","object","properties",Map.of("prioridades",priorities),
                "required",List.of("prioridades"),"additionalProperties",false);
    }
}
