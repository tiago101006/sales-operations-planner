package pt.tiagodias.sop.reports;

import java.io.IOException;
import java.math.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;
import pt.tiagodias.sop.monitoring.*;
import static pt.tiagodias.sop.reports.ReportPdf.*;
import static pt.tiagodias.sop.planning.CalendarController.LISBON;

record PlanningReport(String title,String target,String source,List<Row> data,InsightDtos.Relatorio insight) {
    record Row(String product,String unit,String period,String base,String value,MonitoringDtos.Celula cell) {}
    private record Point(String month,BigDecimal base,BigDecimal value,BigDecimal actual) {}
    private static final DateTimeFormatter STAMP=DateTimeFormatter.ofPattern("dd/MM/yyyy 'às' HH:mm").withZone(LISBON);
    static String date(Instant value) { return STAMP.format(value); }
    static String month(String period) { return period.substring(5)+"/"+period.substring(0,4); }
    private static String fmt(BigDecimal n) {
        return n==null ? "n/d" : n.stripTrailingZeros().toPlainString().replace('.',',');
    }
    private static String num(String s) { return s==null ? "n/d" : fmt(new BigDecimal(s)); }
    private static String pct(String s) { return s==null ? "n/d" : num(s)+"%"; }
    private static BigDecimal sum(List<String> values) {
        if(values.stream().anyMatch(Objects::isNull)) return null;
        return values.stream().map(BigDecimal::new).reduce(BigDecimal.ZERO,BigDecimal::add);
    }

    byte[] render(boolean detail) throws IOException {
        boolean monitoring=data.get(0).cell()!=null;
        var units=data.stream().collect(Collectors.groupingBy(Row::unit,TreeMap::new,Collectors.toList()));
        var periods=data.stream().map(Row::period).sorted().toList();
        var products=data.stream().map(Row::product).distinct().count();
        try(var pdf=new ReportPdf(title,"Emitido em "+date(Instant.now())+" (Lisboa)")) {
            pdf.banner(title,month(periods.get(0))+" a "+month(periods.get(periods.size()-1))+"    /    "+
                (products==1?"1 produto":products+" produtos")+"    /    "+(detail?"Relatório detalhado":"Resumo executivo"));
            pdf.paragraph(source);
            if(products==1) pdf.paragraph("Produto: "+data.get(0).product());
            for(var group:units.entrySet()) {
                var rows=group.getValue();
                String unit=group.getKey();
                var points=new ArrayList<Point>();
                var monthly=rows.stream().collect(Collectors.groupingBy(Row::period,TreeMap::new,Collectors.toList()));
                for(var entry:monthly.entrySet()) {
                    var lines=entry.getValue();
                    points.add(new Point(entry.getKey(),sum(lines.stream().map(Row::base).toList()),
                        sum(lines.stream().map(Row::value).toList()),monitoring ? sum(lines.stream()
                        .map(r->r.cell().elegivelPrecisao()?r.cell().quantidadeRealizada():null).toList()):null));
                }
                pdf.room(monitoring ? 550 : 390);
                pdf.heading("Resultados em "+unit);
                if(monitoring) precision(pdf,rows.stream().map(Row::cell).toList());
                else {
                    var base=sum(rows.stream().map(Row::base).toList());
                    if(target==null) pdf.metrics("Previsão total",fmt(base),"Média mensal",fmt(base.divide(BigDecimal.valueOf(points.size()),4,RoundingMode.HALF_UP)),
                        "Meses",Integer.toString(points.size()));
                    else {
                        var value=sum(rows.stream().map(Row::value).toList());
                        pdf.metrics("Previsão base",fmt(base),target,fmt(value),"Variação",fmt(value.subtract(base)));
                    }
                }
                chart(pdf,points,monitoring);
                if(monitoring && points.stream().anyMatch(p->p.actual()==null))
                    pdf.paragraph("O realizado só aparece nos meses com dados comparáveis para todos os produtos deste grupo.");
                if((!monitoring || detail) && !(detail && products==1)) {
                    var totals=points.stream().map(p->new String[]{month(p.month()),fmt(p.base()),fmt(p.value()),fmt(p.actual())})
                        .map(r->Arrays.copyOf(r,monitoring?4:target==null?2:3)).toList();
                    pdf.table("Totais mensais ("+unit+")",Arrays.copyOf(new String[]{"Mês","Previsão base",target,"Realizado"},totals.get(0).length),
                        monitoring?new int[]{95,140,140,140}:target==null?new int[]{215,300}:new int[]{135,190,190},totals);
                }
            }
            if(insight!=null) {
                pdf.room(260);
                pdf.heading("Análise inteligente");
                pdf.paragraph("Gerada em "+date(insight.geradoEm())+". A IA local ordenou as recomendações.");
                for(var section:insight.analise().secoes()) {
                    pdf.heading(section.titulo());
                    for(String paragraph:section.paragrafos()) pdf.paragraph(paragraph);
                }
            }
            if(detail) appendix(pdf,monitoring);
            return pdf.finish();
        }
    }

    private void precision(ReportPdf pdf,List<MonitoringDtos.Celula> cells) throws IOException {
        var m=MonitoringMetrics.metrics(cells);
        var o=MonitoringMetrics.operation(cells);
        pdf.metrics("MAE base",num(m.maeBase()),"MAE aprovado",num(m.maeAprovado()),"Ganho do ajuste",num(m.ganhoAjuste()),"Cobertura",pct(m.coberturaPercentagem()));
        if(m.paresMae()==0) pdf.paragraph("Não há dados comparáveis para determinar se os ajustes melhoraram a previsão.");
        else {
            var gain=new BigDecimal(m.ganhoAjuste());
            var base=new BigDecimal(m.maeBase());
            String change="";
            if(base.signum()>0 && gain.signum()!=0) {
                var rate=gain.abs().movePointRight(2).divide(base,2,RoundingMode.HALF_UP);
                change=" em "+(rate.signum()==0?"menos de 0,01":rate.toPlainString().replace('.',','))+"%";
            }
            String conclusion=gain.signum()==0?"O erro médio absoluto manteve-se.":
                "O ajuste "+(gain.signum()>0?"reduziu":"aumentou")+" o erro médio absoluto"+change+".";
            pdf.paragraph(conclusion+
                " Comparações válidas: "+m.paresMae()+" de "+m.candidatos()+". MAPE base: "+pct(m.mapeBase())+
                ". MAPE aprovado: "+pct(m.mapeAprovado())+". Pares usados no cálculo do MAPE: "+m.paresMape()+".");
        }
        if(m.paresMae()<m.candidatos()) pdf.paragraph("Exclusões: "+m.planosTardios()+" por publicação tardia, "+m.periodosNaoFechados()+
            " por mês ainda aberto, "+m.emFalta()+" sem realizado e "+m.realizadosAposCorte()+" após o corte.");
        if(o.registosConhecidos()>0)
            pdf.metrics("Nível de serviço",pct(o.nivelServicoPercentagem()),"Rutura",pct(o.ruturaPercentagem()),"Excesso médio",num(o.excessoStockMedio()),"Perdas",num(o.unidadesPerdidasTotal()));
        else pdf.paragraph("Sem dados operacionais elegíveis para este período.");
        pdf.paragraph("A cobertura indica a percentagem de pares comparáveis. O cálculo do MAPE exclui os meses com procura real nula. A sigla n/d indica que o valor não está disponível.");
    }

    private void appendix(ReportPdf pdf,boolean monitoring) throws IOException {
        var rows=new ArrayList<String[]>();
        for(var r:data) {
            String[] values={r.product(),month(r.period()),r.unit(),num(r.base()),num(r.value()),
                    monitoring?num(r.cell().quantidadeRealizada()):"",monitoring?(r.cell().elegivelPrecisao()?"Sim":"Não"):""};
            rows.add(Arrays.copyOf(values,monitoring?7:target==null?4:5));
        }
        pdf.table("Detalhe por produto e mês",Arrays.copyOf(new String[]{"Produto","Mês","Unid.","Base",target,"Realizado","Elegível"},rows.get(0).length),
            monitoring?new int[]{102,57,46,87,87,87,49}:target==null?new int[]{170,90,90,165}:new int[]{140,69,66,120,120},rows);
    }

    // Match chartScale in ui.mjs, retaining decimal precision for small variations.
    record Scale(BigDecimal min,BigDecimal step,int intervals) {
        static Scale of(BigDecimal low,BigDecimal high) {
            var span=high.subtract(low);
            var margin=span.signum()==0
                ? high.abs().movePointLeft(2).multiply(BigDecimal.valueOf(2)).max(BigDecimal.ONE).divide(BigDecimal.valueOf(2))
                : span.multiply(new BigDecimal("0.04"));
            var from=low.subtract(margin);
            if(low.signum()>=0) from=from.max(BigDecimal.ZERO);
            var to=high.add(margin);
            var raw=to.subtract(from).divide(new BigDecimal("5.5"),MathContext.DECIMAL128);
            var power=BigDecimal.ONE.scaleByPowerOfTen(raw.precision()-raw.scale()-1);
            var step=List.of("1","2","2.5","5","10").stream().map(n->power.multiply(new BigDecimal(n)))
                .filter(n->n.compareTo(raw)>=0).findFirst().orElseThrow();
            var first=from.divide(step,0,RoundingMode.FLOOR);
            return new Scale(first.multiply(step),step,to.divide(step,0,RoundingMode.CEILING).subtract(first).intValueExact());
        }
    }

    private static String tick(BigDecimal value) {
        String label=fmt(value);
        return label.length()>11 ? value.round(new MathContext(6)).stripTrailingZeros().toEngineeringString().replace('.',',') : label;
    }

    private void chart(ReportPdf pdf,List<Point> points,boolean monitoring) throws IOException {
        int start=pdf.reserve(282), top=start+43, bottom=top+202;
        int[] colors={GREEN,CLAY,BLUE};
        boolean actual=monitoring && points.stream().anyMatch(p->p.actual()!=null);
        String[] names={"Previsão base",monitoring?"Plano aprovado":target,"Realizado"};
        int count=actual?3:target==null?1:2;
        var values=points.stream().flatMap(p->java.util.stream.Stream.of(p.base(),p.value(),p.actual()))
            .filter(Objects::nonNull).sorted().toList();
        var axis=Scale.of(values.get(0),values.get(values.size()-1));
        var range=axis.step.multiply(BigDecimal.valueOf(axis.intervals));
        var ticks=new ArrayList<String>();
        for(int i=0;i<=axis.intervals;i++) ticks.add(tick(axis.min.add(axis.step.multiply(BigDecimal.valueOf(i)))));
        int left=LEFT+12+ticks.stream().mapToInt(String::length).max().orElse(0)*6;
        float dx=(END-left)/(float)points.size(), first=left+dx/2;
        boolean years=!points.get(0).month.substring(0,4).equals(points.get(points.size()-1).month.substring(0,4));
        int stride=(int)Math.ceil(points.size()/(years?9d:12d));
        for(int i=0;i<points.size();i+=stride) {
            var period=points.get(i).month;
            var label=YearMonth.parse(period).getMonth().getDisplayName(java.time.format.TextStyle.SHORT,Locale.forLanguageTag("pt-PT")).replace(".","");
            pdf.centered(label.substring(0,1).toUpperCase(Locale.ROOT)+label.substring(1)+(years?" "+period.substring(2,4):""),first+i*dx,bottom+20,10);
        }
        for(int i=0;i<ticks.size();i++) {
            float y=bottom-(bottom-top)*i/(float)axis.intervals;
            pdf.line(left,y,END,y,PALE,.8f);
            pdf.right(ticks.get(i),left-9,y+3,10,false,MUTED);
        }
        for(int s=count-1;s>=0;s--) {
            int key=LEFT+6+s*169;
            boolean dashed=s==0 && count>1;
            float thickness=s==count-1?2.3f:dashed?1.5f:1.9f;
            pdf.trace(key,25,List.of(start+14f,start+14f),colors[s],dashed,thickness);
            pdf.marker(key+12.5f,start+14,s,colors[s]);
            pdf.text(names[s],key+33,start+17,10,true,INK);
            var segment=new ArrayList<Float>();
            for(int i=0;i<=points.size();i++) {
                Point p=i<points.size()?points.get(i):null;
                BigDecimal value=p==null?null:s==0?p.base:s==1?p.value:p.actual;
                if(value!=null) {
                    segment.add(bottom-(bottom-top)*value.subtract(axis.min).divide(range,MathContext.DECIMAL64).floatValue());
                } else if(!segment.isEmpty()) {
                    float x=first+(i-segment.size())*dx;
                    if(segment.size()>1) {
                        if(s==count-1) pdf.shade(x,dx,segment,colors[s],top,bottom);
                        pdf.trace(x,dx,segment,colors[s],dashed,thickness);
                    }
                    if(segment.size()==1 || s==count-1)
                        for(int j=0;j<segment.size();j++) pdf.marker(x+j*dx,segment.get(j),s,colors[s]);
                    segment.clear();
                }
            }
        }
    }
}
