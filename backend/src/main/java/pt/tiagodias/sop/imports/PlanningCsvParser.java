package pt.tiagodias.sop.imports;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.time.*;
import java.util.*;
import org.apache.commons.csv.*;
import static pt.tiagodias.sop.imports.ImportDtos.*;

final class PlanningCsvParser {
    record Month(YearMonth period, int workingDays, int holidays, String special) {}
    record Campaign(long line, String code, LocalDate start, LocalDate end, String description) {}
    record Parsed(List<Month> months, List<Campaign> campaigns, List<Diagnostico> errors, int count) {}
    private record Key(String code, LocalDate start, LocalDate end, String description) {}

    static Parsed parse(byte[] bytes, String type) {
        var months = new ArrayList<Month>();
        var campaigns = new ArrayList<Campaign>();
        var errors = new ArrayList<Diagnostico>();
        var periods = new HashSet<YearMonth>();
        var keys = new HashSet<Key>();
        boolean calendar = type.equals("CALENDARIO");
        var expected = calendar ? Set.of("periodo","dias_uteis","feriados","periodo_especial")
                                : Set.of("produto","inicio","fim","descricao");
        int count = 0;
        var format = CSVFormat.RFC4180.builder().setDelimiter(';').setHeader().setSkipHeaderRecord(true)
                .setDuplicateHeaderMode(DuplicateHeaderMode.DISALLOW).get();
        try {
            String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            try (var csv = format.parse(new StringReader(text.startsWith("\uFEFF") ? text.substring(1) : text))) {
                var headers = new HashSet<>(csv.getHeaderNames());
                if (calendar) headers.add("periodo_especial");
                if (!headers.equals(expected)) {
                    erro(errors,1,"cabecalho","CABECALHO_INVALIDO","Confirma os nomes das colunas no ficheiro de exemplo.");
                    return new Parsed(months,campaigns,errors,0);
                }
                for (var row : csv) {
                    long line = ++count + 1L;
                    if (count > HistoricoCsvParser.MAX_ROWS) {
                        erro(errors,line,"ficheiro","LIMITE_LINHAS","O limite é de 100 000 registos.");
                        break;
                    }
                    if (!row.isConsistent()) {
                        erro(errors,line,"linha","COLUNAS_INVALIDAS","O número de colunas difere do cabeçalho.");
                        continue;
                    }
                    String field = calendar ? "periodo" : "produto";
                    try {
                        if (calendar) {
                            String value = row.get(field).strip();
                            if (!value.matches("[1-9][0-9]{3}-[0-9]{2}")) throw new DateTimeException("");
                            var period = YearMonth.parse(value);
                            field = "dias_uteis";
                            int days = days(row.get(field), period);
                            field = "feriados";
                            int holidays = days(row.get(field), period);
                            if (days + holidays > period.lengthOfMonth())
                                throw new IllegalArgumentException("A soma dos dias úteis e dos feriados excede os dias do mês.");
                            field = "periodo_especial";
                            String special = row.isMapped(field) ? label(row.get(field),160) : "";
                            if (!periods.add(period)) erro(errors,line,"periodo","CHAVE_DUPLICADA","O mês já consta do ficheiro.");
                            else months.add(new Month(period, days, holidays, special.isEmpty() ? null : special));
                        } else {
                            String code = row.get(field).strip();
                            if (!code.matches("[A-Za-z0-9._-]{1,64}")) throw new IllegalArgumentException("Código de produto inválido.");
                            field = "inicio";
                            var start = date(row.get(field));
                            field = "fim";
                            var end = date(row.get(field));
                            if (end.isBefore(start)) throw new IllegalArgumentException("A promoção termina antes de começar.");
                            field = "descricao";
                            String description = label(row.get(field),255);
                            if (description.isEmpty()) throw new IllegalArgumentException("Indica o nome da promoção.");
                            if (!keys.add(new Key(code,start,end,description.toLowerCase(Locale.ROOT))))
                                erro(errors,line,"produto,inicio,fim,descricao","CHAVE_DUPLICADA","A promoção já consta do ficheiro para este produto.");
                            else campaigns.add(new Campaign(line,code,start,end,description));
                        }
                    } catch (DateTimeException ex) {
                        erro(errors,line,field,"DATA_INVALIDA", calendar ? "Indica um mês válido em AAAA-MM." : "Indica uma data válida em AAAA-MM-DD.");
                    } catch (IllegalArgumentException ex) {
                        erro(errors,line,field,"VALOR_INVALIDO",ex.getMessage());
                    }
                }
                if (count == 0) erro(errors,2,"ficheiro","SEM_REGISTOS","O ficheiro não contém registos.");
            }
        } catch (CharacterCodingException ex) {
            erro(errors,0,"ficheiro","UTF8_INVALIDO","O ficheiro deve usar UTF-8.");
        } catch (IOException | UncheckedIOException | IllegalArgumentException ex) {
            erro(errors,count+1L,"ficheiro","CSV_INVALIDO","Confirma o cabeçalho, as aspas e o separador do CSV.");
        }
        return new Parsed(months,campaigns,errors,count);
    }

    private static LocalDate date(String raw) {
        String value = raw.strip();
        if (!value.matches("[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}")) throw new DateTimeException("");
        return LocalDate.parse(value);
    }

    private static int days(String raw, YearMonth period) {
        String value = raw.strip();
        if (!value.matches("[0-9]{1,2}") || Integer.parseInt(value) > period.lengthOfMonth())
            throw new IllegalArgumentException("Indica um número inteiro entre 0 e " + period.lengthOfMonth() + ".");
        return Integer.parseInt(value);
    }

    private static String label(String raw, int limit) {
        String value = raw.strip();
        if (value.length() > limit || value.chars().anyMatch(Character::isISOControl))
            throw new IllegalArgumentException("Usa uma única linha com até " + limit + " caracteres.");
        return value;
    }
}
