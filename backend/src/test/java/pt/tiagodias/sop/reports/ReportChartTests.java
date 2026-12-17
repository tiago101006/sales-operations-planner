package pt.tiagodias.sop.reports;

import java.math.BigDecimal;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class ReportChartTests {
    @Test
    void adjustsAxisToTheMonthlyRange() {
        var scale=PlanningReport.Scale.of(new BigDecimal("859"),new BigDecimal("1687.5"));
        assertThat(scale.min()).isEqualByComparingTo("800");
        assertThat(scale.step()).isEqualByComparingTo("200");
        assertThat(scale.intervals()).isEqualTo(5);
    }

    @Test
    void flatAndSingleMonthChartsRemainReadableAcrossYears() throws Exception {
        var dec=new PlanningReport.Row("A","kg","2025-12","0",null,null);
        var jan=new PlanningReport.Row("A","kg","2026-01","0",null,null);
        for(var rows:List.of(List.of(dec),List.of(dec,jan))) {
            var report=new PlanningReport("Previsão",null,"Teste",rows,null);
            try(var doc=Loader.loadPDF(report.render(false))) {
                var text=new PDFTextStripper().getText(doc);
                assertThat(text).contains("Dez","Previsão base");
                if(rows.size()>1) assertThat(text).contains("Dez 25","Jan 26");
            }
        }
    }
}
