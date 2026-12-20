package pt.tiagodias.sop.reports;

import java.io.IOException;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import pt.tiagodias.sop.planning.MeetingController.Detail;
import static pt.tiagodias.sop.planning.CalendarController.LISBON;

public final class MeetingPdf {
    private static final DateTimeFormatter DATE=DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter TIME=DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(LISBON);

    public static byte[] render(Detail data) throws IOException {
        var m=data.reuniao();
        try (var pdf=new ReportPdf("Reunião S&OP #"+m.id(),TIME.format(ZonedDateTime.now(LISBON)))) {
            pdf.banner(m.concluido() ? "Ata da reunião S&OP" : "Ata provisória",
                    DATE.format(m.dia())+(m.hora()==null ? "" : " às "+m.hora()+" (Lisboa)")+
                    (m.planoId()==null ? "" : "   /   Plano #"+m.planoId()));
            pdf.paragraph(m.titulo());
            if (!m.responsavel().isBlank()) pdf.paragraph("Responsável · "+m.responsavel());
            pdf.heading("Ordem de trabalhos");
            if (m.ordem()!=null && !m.ordem().isBlank()) {
                for (String line:m.ordem().lines().toList()) pdf.paragraph(line);
            } else pdf.paragraph("Sem pontos registados.");
            if (!m.notas().isBlank()) {
                pdf.heading("Notas");
                pdf.paragraph(m.notas());
            }
            pdf.heading("Decisões");
            if (data.decisoes().isEmpty()) pdf.paragraph("Sem decisões registadas.");
            for (var d:data.decisoes()) {
                pdf.room(45);
                pdf.paragraph("#"+d.id()+" · "+d.autor()+" · "+TIME.format(d.criadoEm()));
                pdf.paragraph(d.texto());
            }
            pdf.heading("Tarefas à data da exportação");
            if (data.tarefas().isEmpty()) pdf.paragraph("Sem tarefas atribuídas.");
            for (var t:data.tarefas()) {
                pdf.room(85);
                pdf.paragraph("#"+t.id()+(t.decisaoId()==null ? "" : " · Decisão #"+t.decisaoId())+" · "+t.titulo());
                String progress=switch(t.estado()) {
                    case CONCLUIDA -> "Concluída";
                    case EM_CURSO -> "Em curso";
                    case PENDENTE -> "Pendente";
                };
                pdf.paragraph(t.responsavel()+" · "+DATE.format(t.prazo())+" · Prioridade "+
                        t.prioridade().name().toLowerCase(java.util.Locale.ROOT)+" · "+progress);
            }
            return pdf.finish();
        }
    }
}
