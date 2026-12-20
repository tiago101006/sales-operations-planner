package pt.tiagodias.sop.planning;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.Test;
import static pt.tiagodias.sop.planning.SegmentationController.*;

class SegmentationTests {
    private Row row(String id,int value,double deviation) {
        return new Row(id,id,id,"un",BigDecimal.valueOf(value),BigDecimal.ONE,12,100d,deviation);
    }
    private List<Item> result(Row... rows) {
        var end=YearMonth.of(2026,12);
        return classify(new Source("1","VENDAS",end),end.minusMonths(11),1,List.of(rows)).produtos();
    }
    @Test void thresholdsAndOrder() {
        var items=result(row("c",5,26),row("a",80,10),row("b",15,25));
        assertThat(items).extracting(Item::abc).containsExactly("A","B","C");
        assertThat(items).extracting(Item::xyz).containsExactly("X","Y","Z");
        assertThat(items.get(1).peso()).isEqualByComparingTo("15");
    }
    @Test void tiesAndMissingData() {
        assertThat(result(row("a",70,0),row("c",15,0),row("b",15,0))).extracting(Item::abc).containsOnly("A");
        var items=result(row("d",0,0),new Row("e","e","e","kg",BigDecimal.TEN,null,12,0d,0d));
        assertThat(items.get(0).abc()).isNull();
        assertThat(items.get(1).xyz()).isNull();
        assertThat(items.get(1).valor()).isNull();
    }
}
