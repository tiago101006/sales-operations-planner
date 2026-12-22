package pt.tiagodias.sop;

import java.io.StringReader;
import java.math.BigDecimal;
import java.net.*;
import java.net.http.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import org.apache.commons.csv.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import pt.tiagodias.sop.identity.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties={"MYSQL_PASSWORD=test-only","spring.application.name=sop-plan-tests"})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PlanWorkflowTests {
    private static final String PASSWORD="Password-planning-123";
    private static final String UNIT="kg;\"açúcar\"\nmedido";
    private final JsonMapper json=JsonMapper.builder().build();
    @LocalServerPort private int port;
    @Autowired private IdentityService users;
    @Autowired private JdbcTemplate jdbc;
    private Browser admin,planner,approver,other,dual,consumer,commercial;
    private long product,zero,lot,execution;
    private String approverId,dualId;

    @BeforeAll
    void fixtures()throws Exception {
        String adminId=users.createFirstAdmin("Admin","admin@plan.test",PASSWORD).id();
        users.create("Planeador","planner@plan.test",PASSWORD,Set.of(Papel.PLANEADOR));
        approverId=users.create("Aprovador","approver@plan.test",PASSWORD,Set.of(Papel.APROVADOR)).id();
        users.create("Outro aprovador","other@plan.test",PASSWORD,Set.of(Papel.APROVADOR));
        dualId=users.create("Planeador e aprovador","dual@plan.test",PASSWORD,Set.of(Papel.PLANEADOR,Papel.APROVADOR)).id();
        users.create("Consumidor","consumer@plan.test",PASSWORD,Set.of(Papel.CONSUMIDOR));
        users.create("Comercial","commercial@plan.test",PASSWORD,Set.of(Papel.COMERCIAL));
        jdbc.update("INSERT INTO produto(codigo,nome,unidade) VALUES ('PLAN_A','Produto','un'),('PLAN_Z','Zero',?)",UNIT);
        product=jdbc.queryForObject("SELECT id FROM produto WHERE codigo='PLAN_A'",Long.class);
        zero=jdbc.queryForObject("SELECT id FROM produto WHERE codigo='PLAN_Z'",Long.class);
        jdbc.update("INSERT INTO lote(tipo,estado,origem,nome_ficheiro,localizacao_ficheiro,sha256,versao_esquema,importado_por,disponivel_em,validado_em) VALUES ('HISTORICO','VALIDADO','fixture','planning.csv','fixture',REPEAT('a',64),'v1',?,'2026-11-01','2026-11-01')",Long.valueOf(adminId));
        lot=jdbc.queryForObject("SELECT id FROM lote WHERE nome_ficheiro='planning.csv'",Long.class);
        execution=newExecution(Long.parseLong(adminId),0);
        admin=login("admin");planner=login("planner");approver=login("approver");other=login("other");
        dual=login("dual");consumer=login("consumer");commercial=login("commercial");
    }
    private long newExecution(long author,int extras) {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO execucao_previsao(lote_historico_id,tipo_serie,corte_temporal,ultimo_periodo_treino,horizonte_meses,metodo_pedido,parametros,versao_software,versao_motor,estado,criado_por) VALUES (?,'VENDAS','2026-11-05','2026-10-01',3,'MEDIA_MOVEL','{}',?,'fixture','CONCLUIDA',?)",lot,marker,author);
        long id=jdbc.queryForObject("SELECT id FROM execucao_previsao WHERE versao_software=?",Long.class,marker);
        var products=new ArrayList<Long>(List.of(product,zero));
        for(int i=0;i<extras;i++) {
            String code="BULK_"+marker.substring(0,8)+"_"+String.format("%03d",i);
            jdbc.update("INSERT INTO produto(codigo,nome,unidade) VALUES (?,'Teste','un')",code);
            products.add(jdbc.queryForObject("SELECT id FROM produto WHERE codigo=?",Long.class,code));
        }
        for(long p:products) {
            jdbc.update("INSERT INTO execucao_produto(execucao_id,produto_id,metodo_aplicado,parametros_aplicados,estado) VALUES (?,?,'MEDIA_MOVEL','{}','PREVISTO')",id,p);
            for(int i=0;i<3;i++) { jdbc.update("INSERT INTO linha_previsao VALUES (?,?,?,?)",id,p,LocalDate.of(2026,11,1).plusMonths(i),p==zero?BigDecimal.ZERO:new BigDecimal("100")); }
        }
        return id;
    }
    private final class Browser {
        final HttpClient client=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        String token;
        HttpResponse<String> request(String method,String path,Object body,boolean csrf)throws Exception {
            var builder=HttpRequest.newBuilder(URI.create("http://localhost:"+port+path));
            if(csrf) { builder.header("X-CSRF-TOKEN",token); }
            if(body==null) { builder.method(method,HttpRequest.BodyPublishers.noBody()); }
            else { builder.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))); }
            return client.send(builder.build(),HttpResponse.BodyHandlers.ofString());
        }
        JsonNode get(String path)throws Exception { return response(request("GET",path,null,false),200); }
        HttpResponse<String> post(String path,Object body)throws Exception { return request("POST",path,body,true); }
        void csrf()throws Exception { token=get("/api/v1/auth/csrf").get("token").asText(); }
    }
    private Browser login(String name)throws Exception {
        var browser=new Browser();browser.csrf();response(browser.post("/api/v1/auth/login",Map.of("email",name+"@plan.test","password",PASSWORD)),200);browser.csrf();return browser;
    }
    private JsonNode response(HttpResponse<String> response,int code) {
        assertThat(response.statusCode()).as(response.body()).isEqualTo(code);return json.readTree(response.body());
    }
    private JsonNode create(Browser actor,long source)throws Exception {
        return response(actor.post("/api/v1/cenarios",Map.of("execucaoId",Long.toString(source),"nome","Ensaio "+UUID.randomUUID(),"tipo","OTIMISTA","fator","1.1","pressupostos",Map.of("descricao","Hipotese de teste"))),201);
    }
    private JsonNode create()throws Exception { return create(admin,execution); }
    private String rev(JsonNode scenario) { return scenario.get("revisao").get("id").asText(); }
    private String path(String revision,String operation) { return "/api/v1/revisoes/"+revision+"/"+operation; }
    private Map<String,Object> version(long version) { return Map.of("versaoEsperada",version); }
    private Map<String,Object> adjustment(long version) { return Map.of("produtoId",Long.toString(product),"periodo","2026-11","quantidade","120.0000","justificacao","Ajuste de ensaio","versaoEsperada",version); }
    private JsonNode submit(String revision,long version)throws Exception { return response(admin.post(path(revision,"submissao"),version(version)),200); }
    private JsonNode approve(String revision,long version)throws Exception { return response(approver.post(path(revision,"aprovacao"),version(version)),201); }
    private JsonNode revision(String revision)throws Exception { return admin.get("/api/v1/revisoes/"+revision); }
    private JsonNode copy(Browser actor,JsonNode scenario,String origin,long version,String factor)throws Exception {
        var body=new HashMap<String,Object>(Map.of("revisaoOrigemId",origin,"versaoOrigemEsperada",version));
        if(factor!=null) { body.put("fator",factor); }
        return response(actor.post("/api/v1/cenarios/"+scenario.get("cenario").get("id").asText()+"/revisoes",body),201);
    }
    private long count(String table,String revision) { return jdbc.queryForObject("SELECT COUNT(*) FROM "+table+" WHERE revisao_id=?",Long.class,Long.valueOf(revision)); }

    private static final String INBOX = "/api/v1/notificacoes";

    @Test
    void batchChangesAreAtomicAndAudited() throws Exception {
        String revision=rev(create());
        String url=path(revision,"ajustes/lote");
        var line=Map.of("produtoId",product,"periodo","2026-11","quantidade","110.5000");
        var other=Map.of("produtoId",product,"periodo","2026-12","quantidade","99.0000");
        var body=Map.of("linhas",List.of(line,other),"versaoEsperada",0,"justificacao","Campanha");
        response(commercial.post(url,body),403);
        response(admin.post(url,Map.of("linhas",List.of(line,line),"versaoEsperada",0,"justificacao","Teste")),422);
        assertThat(count("ajuste",revision)).isZero();
        response(planner.post(url,body),200);
        assertThat(count("ajuste",revision)).isEqualTo(2);
        response(admin.post(url,body),409);
        submit(revision,2);
    }

    @Test
    void financialInputsBelongToThePlanAndRejectStaleOrPartialEdits() throws Exception {
        String revision=rev(create());
        submit(revision,0);
        String plan=approve(revision,1).get("planoId").asText();
        String path="/api/v1/financeiro/"+plan;
        var price=Map.of("preco",10,"custo",5.5,"armazenagem",0.0001);
        var budget=Map.of("fixos",100,"limite",10000,"encomenda",4,"suplemento",0,
            "produtos",Map.of(""+product,price,""+zero,price));
        var input=Map.of("versao",0,"parametros",budget);
        response(consumer.request("GET",path,null,false),403);
        response(commercial.request("PUT",path,input,true),403);
        response(planner.request("PUT",path,input,false),403);
        response(planner.request("PUT",path,Map.of("versao",0,"parametros",Map.of("fixos",0)),true),422);
        response(planner.request("PUT",path,input,true),200);
        response(admin.request("PUT",path,input,true),409);
        response(admin.request("PUT",path,Map.of("versao",1,"parametros",budget),true),200);
        var saved=approver.get(path);
        assertThat(saved.get("versao").asInt()).isEqualTo(2);
        assertThat(saved.get("parametros").get("produtos").get(""+product).get("custo").asDouble()).isEqualTo(5.5);
    }

    @Test
    void stockPoliciesAreVersionedAndRestrictedToInternalUsers() throws Exception {
        String revision=rev(create());
        submit(revision,0);
        String plan=approve(revision,1).get("planoId").asText();
        String path="/api/v1/stocks/"+plan;
        var policy=Map.of("produtoId",product,"inicio","2026-11","saldo",50,"prazo",14,"reserva",7,"cobertura",1,"versao",0);
        response(consumer.request("GET","/api/v1/stocks",null,false),403);
        response(commercial.request("PUT",path,policy,true),403);
        response(planner.request("PUT",path,policy,false),403);
        response(planner.request("PUT",path,policy,true),200);
        response(planner.request("PUT",path,policy,true),409);
        var saved=commercial.get(path);
        assertThat(saved.size()).isEqualTo(3);
        assertThat(saved.get(0).get("politica").get("inicio").asText()).isEqualTo("2026-11");
        response(admin.request("PUT",path,Map.of("produtoId",product,"inicio","2026-12","saldo",20,"prazo",1,"reserva",3,"cobertura",2,"versao",1),true),200);
        assertThat(planner.get(path).size()).isEqualTo(2);
        var batch=Map.of("versoes",Map.of(""+product,2),"prazo",0);
        response(commercial.request("PUT",path+"/regras",batch,true),403);
        response(admin.request("PUT",path+"/regras",Map.of("versoes",Map.of(""+product,2,"999999999",1),"prazo",20),true),409);
        response(planner.request("PUT",path+"/regras",batch,true),200);
        var changed=planner.get(path).get(0).get("politica");
        assertThat(changed.get("saldo").asInt()).isEqualTo(20);
        assertThat(changed.get("prazo").asInt()).isZero();
        assertThat(changed.get("reserva").asInt()).isEqualTo(3);
    }

    @Test
    void capacityIsSeparateFromPublishedQuantitiesAndRejectsStaleUpdates() throws Exception {
        String revision=rev(create());
        submit(revision,0);
        String plan=approve(revision,1).get("planoId").asText();
        String path="/api/v1/capacidade/"+plan;
        String lines="/api/v1/planos/"+plan+"/linhas";
        var before=consumer.get(lines);
        assertThat(planner.get(path).get("versao").asLong()).isZero();
        var hours=Map.of("2026-11",0,"2026-12",150,"2027-01",180);
        var center=Map.of("nome","Embalagem","horas",hours);
        var rate=Map.of("centro",0,"minutos",1.25);
        var config=Map.of("centros",List.of(center),"produtos",Map.of(""+product,rate,""+zero,rate));
        var input=Map.of("versao",0,"configuracao",config);
        response(consumer.request("GET",path,null,false),403);
        response(commercial.request("PUT",path,input,true),403);
        response(planner.request("PUT",path,input,false),403);
        response(planner.request("PUT",path,Map.of("versao",0,"configuracao",Map.of("centros",List.of(center),"produtos",Map.of())),true),422);
        response(planner.request("PUT",path,input,true),200);
        assertThat(commercial.get(path).get("configuracao").get("produtos").get(""+product).get("minutos").asDouble()).isEqualTo(1.25);
        response(admin.request("PUT",path,input,true),409);
        response(admin.request("PUT",path,Map.of("versao",1,"configuracao",config),true),200);
        assertThat(approver.get(path).get("versao").asInt()).isEqualTo(2);
        var first=planner.get(path);
        long simulation=first.get("id").asLong();
        assertThat(first.get("autor").asText()).isNotBlank();
        var copy=Map.of("versao",0,"nome","Segundo turno","configuracao",config);
        response(planner.request("PUT",path,copy,true),200);
        response(planner.request("PUT",path,copy,true),409);
        response(planner.request("PUT",path,Map.of("id",simulation,"versao",2,"nome","Normal","configuracao",config),true),200);
        var list=planner.get(path+"?lista=true");
        assertThat(list.size()).isEqualTo(2);
        String selected=path+"?simulacao="+simulation;
        assertThat(planner.get(selected).get("nome").asText()).isEqualTo("Normal");
        assertThat(planner.get(selected+"&lista=true").size()).isEqualTo(3);
        assertThat(planner.get(selected+"&versao=1").get("nome").asText()).isEqualTo("Capacidade inicial");
        response(planner.request("GET",selected+"&versao=9",null,false),404);
        assertThat(consumer.get(lines)).isEqualTo(before);
    }

    @Test
    void consumerCanDownloadPublishedPlanButNotInternalRevision() throws Exception {
        String revision=rev(create());
        submit(revision,0);
        String plan=approve(revision,1).get("planoId").asText();
        response(consumer.request("GET","/api/v1/revisoes/"+revision+"/relatorio.pdf",null,false),403);
        var uri=URI.create("http://localhost:"+port+"/api/v1/planos/"+plan+"/relatorio.pdf?detalhe=true");
        var result=consumer.client.send(HttpRequest.newBuilder(uri).GET().build(),HttpResponse.BodyHandlers.ofByteArray());
        assertThat(result.statusCode()).isEqualTo(200);
        assertThat(result.headers().firstValue("Content-Type")).contains("application/pdf");
        try (var document=org.apache.pdfbox.Loader.loadPDF(result.body())) {
            var text=new org.apache.pdfbox.text.PDFTextStripper().getText(document);
            assertThat(text).contains("Plano publicado #"+plan,"Detalhe por produto e mês","Página 1 de");
        }
    }

    @Test
    void activityRespectsScopeAndPreservesChanges() throws Exception {
        String url="/api/v1/atividade";
        var product=response(planner.post("/api/v1/produtos",Map.of("codigo","AUD_ONLY","nome","Original","unidade","un")),201);
        String id=product.get("id").asText();
        String path="/api/v1/produtos/"+id;
        var patch=Map.of("nome","Novo nome","versaoEsperada",product.get("versao").asLong());
        response(planner.request("PATCH",path,patch,true),200);
        response(planner.request("PATCH",path,patch,true),409);
        String actor=planner.get("/api/v1/auth/me").get("id").asText();
        String filter="?q=AUD_ONLY&area=Produtos";
        var page=admin.get(url+filter+"&autor="+actor);
        assertThat(page.get("total").asLong()).isEqualTo(2);
        var change=page.get("items").get(0);
        assertThat(change.get("anterior").asText()).contains("Original");
        assertThat(change.get("novo").asText()).contains("Novo nome");
        assertThat(planner.get(url+filter).get("total").asLong()).isEqualTo(2);
        assertThat(commercial.get(url+filter).get("total").asLong()).isZero();
        assertThat(consumer.get(url).get("autores").size()).isZero();
        assertThat(consumer.get(url).toString()).doesNotContain(PASSWORD,"AUD_ONLY","@plan.test");
        response(consumer.request("GET",url+"?autor="+actor,null,false),403);
        response(commercial.request("GET",url+"/exportacao.csv?autor="+actor,null,false),403);
        response(planner.request("GET",url+"?desde=2026-03-20&ate=2026-03-19",null,false),400);
        var export=admin.request("GET",url+"/exportacao.csv"+filter,null,false);
        assertThat(export.statusCode()).isEqualTo(200);
        assertThat(export.body()).contains("Novo nome","Original").doesNotContain(PASSWORD);
        assertThat(admin.get(url+"?q=planning.csv").get("total").asLong()).isPositive();
    }

    @Test
    void meetingDecisionsDeadlinesAndMinutes() throws Exception {
        var day=LocalDate.now(java.time.ZoneId.of("Europe/Lisbon")).minusMonths(2);
        var data=new HashMap<String,Object>(Map.of("titulo","Conselho mensal","categoria","REUNIAO","dia",day.toString(),
                "responsavel","Planeamento","notas","Teste","ordem","Rever os desvios","versao",0,"concluido",false));
        response(planner.post("/api/v1/agenda",data),204);
        String id=planner.get("/api/v1/reunioes?q=Conselho").get(0).get("id").asText();
        String path="/api/v1/reunioes/"+id;
        response(consumer.request("GET",path,null,false),403);
        response(consumer.request("GET",path+"/ata.pdf",null,false),403);
        var decision=Map.of("texto","Aumentar o stock de segurança","versao",0);
        response(commercial.post(path+"/decisoes",decision),403);
        response(planner.post(path+"/decisoes",decision),204);
        response(planner.post(path+"/decisoes",decision),409);
        var ref=planner.get(path).get("decisoes").get(0).get("id").asText();
        var action=Map.of("titulo","Rever encomendas","prazo",day.toString(),"prioridade","ALTA","versao",1,
                "responsavelId",approverId,"decisaoId",ref);
        response(planner.post(path+"/tarefas",action),204);
        String task=approver.get(path).get("tarefas").get(0).get("id").asText();
        assertThat(approver.get(INBOX).toString()).contains("VENCIDA-"+task);
        assertThat(commercial.get(INBOX).toString()).doesNotContain("VENCIDA-"+task);
        String endpoint=path+"/tarefas/"+task;
        var start=Map.of("estado","EM_CURSO","versao",0);
        response(commercial.request("PUT",endpoint,start,true),403);
        response(approver.request("PUT",endpoint,start,true),204);
        response(approver.request("PUT",endpoint,start,true),409);
        response(planner.request("DELETE","/api/v1/agenda/"+id+"?versao=2",null,true),409);
        data.put("concluido",true);
        data.put("versao",2);
        response(planner.request("PUT","/api/v1/agenda/"+id,data,true),204);
        response(approver.request("PUT",endpoint,Map.of("estado","CONCLUIDA","versao",1),true),204);
        assertThat(approver.get(INBOX).toString()).doesNotContain("VENCIDA-"+task);
        var uri=URI.create("http://localhost:"+port+path+"/ata.pdf");
        var result=commercial.client.send(HttpRequest.newBuilder(uri).GET().build(),HttpResponse.BodyHandlers.ofByteArray());
        try (var document=org.apache.pdfbox.Loader.loadPDF(result.body())) {
            assertThat(new org.apache.pdfbox.text.PDFTextStripper().getText(document))
                    .contains("Ata da reunião","Rever os desvios","Aumentar o stock","Rever encomendas","Concluída");
        }
    }

    @Test
    void calendarEnforcesPermissionsAndClearsCompletedReminders() throws Exception {
        String url="/api/v1/agenda";
        var day=LocalDate.now(java.time.ZoneId.of("Europe/Lisbon")).plusDays(7);
        var data=new HashMap<String,Object>(Map.of("titulo","Reunião mensal","hora","14:30","categoria","REUNIAO","dia",day.toString(),
                "responsavel","Equipa","notas","Teste","versao",0,"concluido",false));
        response(consumer.post(url,data),403);
        response(commercial.post(url,data),403);
        response(admin.post(url,data),204);
        String query=url+"?dia="+day;
        var agenda=commercial.get(query);
        assertThat(agenda.path("mes").asText()).isEqualTo(day.toString().substring(0,7));
        assertThat(agenda.get("tarefas").get(0).get("hora").asText()).isEqualTo("14:30");
        String id=agenda.get("tarefas").get(0).get("id").asText();
        assertThat(consumer.get(query).get("tarefas").size()).isZero();
        assertThat(commercial.get(INBOX).toString()).contains("PRAZO-"+id);
        assertThat(consumer.get(INBOX).toString()).doesNotContain("PRAZO-"+id);
        response(commercial.post(INBOX+"/leituras",Map.of("utilizadorId",commercial.get(INBOX).get("utilizadorId").asText(),"chave","PRAZO-"+id)),204);
        data.put("dia",day.minusDays(8).toString());
        response(admin.request("PUT",url+"/"+id,data,true),204);
        assertThat(commercial.get(INBOX).toString()).contains("ATRASO-"+id);
        response(admin.request("PUT",url+"/"+id,data,true),409);
        data.put("versao",1);
        data.put("concluido",true);
        response(admin.request("PUT",url+"/"+id,data,true),204);
        assertThat(commercial.get(INBOX).toString()).doesNotContain("ATRASO-"+id);
        response(admin.request("DELETE",url+"/"+id+"?versao=2",null,true),204);
        assertThat(commercial.get(query).get("tarefas").size()).isZero();
    }

    @Test
    void notificationsFollowDecisionsAndKeepReceiptsPrivate() throws Exception {
        response(new Browser().request("GET", INBOX, null, false), 401);
        String r = rev(create());
        submit(r, 0);
        String pending = "APROVACAO-" + r;
        assertThat(approver.get(INBOX).get("items").get(0).get("chave").asText()).isEqualTo(pending);
        assertThat(admin.get(INBOX).toString()).doesNotContain("APROVACAO-");
        assertThat(consumer.get(INBOX).toString()).doesNotContain("APROVACAO-");
        var one = Map.of("utilizadorId",approverId,"chave",pending);
        response(approver.request("POST", INBOX+"/leituras", one, false), 403);
        response(other.post(INBOX+"/leituras",one),403);
        for (int i=0; i<2; i++) assertThat(approver.post(INBOX+"/leituras",one).statusCode()).isEqualTo(204);
        assertThat(approver.get(INBOX+"?naoLidas=true").toString()).doesNotContain(pending+"\"");
        assertThat(other.get(INBOX).get("items").get(0).get("lida").asBoolean()).isFalse();
        String plan = approve(r,1).get("planoId").asText();
        assertThat(other.get(INBOX).toString()).doesNotContain(pending+"\"");
        var plans = consumer.get(INBOX);
        assertThat(plans.get("items").get(0).get("chave").asText()).isEqualTo("PLANO-"+plan);
        var all = Map.of("utilizadorId",plans.get("utilizadorId").asText(),"todas",true);
        assertThat(consumer.post(INBOX+"/leituras",all).statusCode()).isEqualTo(204);
        assertThat(consumer.get(INBOX+"?resumo=true").get("naoLidas").asLong()).isZero();
        assertThat(consumer.get(INBOX).get("items").get(0).get("lida").asBoolean()).isTrue();
        assertThat(commercial.get(INBOX).get("items").get(0).get("lida").asBoolean()).isFalse();
    }

    @Test
    void globalSearchRespectsRolesAndFindsThePublishedPlan() throws Exception {
        String path="/api/v1/pesquisa?texto=";
        var created=create();
        String scenario=created.get("cenario").get("id").asText();
        String revision=rev(created);
        submit(revision,0);
        String id=approve(revision,1).get("planoId").asText();
        assertThat(new Browser().request("GET",path+"teste",null,false).statusCode()).isEqualTo(401);
        for (Browser reader:List.of(admin,planner,approver,commercial)) {
            var result=reader.get(path+"%23"+scenario);
            assertThat(result.get("cenarios").get("items").get(0).get("id").asText()).isEqualTo(scenario);
            assertThat(reader.get(path+"media%20movel").get("previsoes").get("items").size()).isPositive();
        }
        var publicResults=consumer.get(path+"%23"+id);
        assertThat(publicResults.has("cenarios")).isFalse();
        assertThat(publicResults.has("previsoes")).isFalse();
        var hit=publicResults.get("planos").get("items").get(0);
        assertThat(hit.get("id").asText()).isEqualTo(id);
        assertThat(hit.get("periodoInicio").asText()).isEqualTo("2026-11");
        assertThat(hit.get("periodoFim").asText()).isEqualTo("2027-01");
        assertThat(consumer.get(path+"2027&tipo=planos").get("planos").get("items").size()).isPositive();
        assertThat(consumer.get(path+"2026-12&tipo=planos").get("planos").get("items").get(0).get("id").asText()).isEqualTo(id);
        assertThat(consumer.get(path+"2027-02&tipo=planos").get("planos").get("items").size()).isZero();
        for (String type:List.of("cenarios","previsoes"))
            assertThat(consumer.request("GET",path+"1&tipo="+type,null,false).statusCode()).isEqualTo(403);
    }

    @Test
    void globalSearchHandlesAccentsLiteralCharactersAndPagination() throws Exception {
        String path="/api/v1/pesquisa?texto=";
        for (int i=0;i<22;i++)
            jdbc.update("INSERT INTO produto(codigo,nome,unidade) VALUES (?, 'Café com açúcar', 'un')","FIND_"+i);
        var summary=consumer.get(path+"acucar%20cafe").get("produtos");
        assertThat(summary.get("items").size()).isEqualTo(4);
        assertThat(summary.get("mais").asBoolean()).isTrue();
        var first=consumer.get(path+"find_1&tipo=produtos").get("produtos").get("items").get(0);
        assertThat(first.get("codigo").asText()).isEqualTo("FIND_1");
        assertThat(consumer.get(path+"find%25").get("produtos").get("items").size()).isZero();
        var last=consumer.get(path+"find_&tipo=produtos&page=1").get("produtos");
        assertThat(last.get("items").size()).isEqualTo(2);
        assertThat(last.get("mais").asBoolean()).isFalse();
        for (String bad:List.of("a".repeat(161),"a&tipo=equipa","a&page=-1","a&page=1"))
            assertThat(admin.request("GET",path+bad,null,false).statusCode()).isEqualTo(422);
    }

    @Test
    void publicationOrderUsesDatesAndProductSelectionIsExact() throws Exception {
        String first=rev(create()), second=rev(create());
        submit(first,0);submit(second,0);
        String recent=approve(first,1).get("planoId").asText();
        String older=approve(second,1).get("planoId").asText();
        jdbc.update("UPDATE plano_publicado SET publicado_em='2010-01-01' WHERE id=?",older);
        assertThat(consumer.get("/api/v1/planos?size=1").get("items").get(0).get("id").asText()).isEqualTo(recent);
        assertThat(consumer.get("/api/v1/planos?size=1&ordem=-id").get("items").get(0).get("id").asText()).isEqualTo(older);
        var header=consumer.get("/api/v1/planos/"+recent);
        assertThat(header.get("periodoInicio").asText()).isEqualTo("2026-11");
        assertThat(header.get("periodoFim").asText()).isEqualTo("2027-01");
        String pref="/api/v1/planos/preferencias";
        var favorite=Map.of("acao","FAVORITO","planoId",recent);
        response(consumer.request("PUT",pref,favorite,false),403);
        response(consumer.request("PUT",pref,favorite,true),200);
        response(consumer.request("PUT",pref,Map.of("acao","SELECIONAR","planoId",older),true),200);
        assertThat(consumer.get(pref).get("favorito").asText()).isEqualTo(recent);
        assertThat(admin.get(pref).path("favorito").asText("")).isEmpty();
        response(consumer.request("PUT",pref,Map.of("acao","REMOVER","planoId",recent),true),200);
        assertThat(consumer.get(pref).path("favorito").asText("")).isEmpty();
        assertThat(consumer.get(pref).get("ultimo").asText()).isEqualTo(older);
        String path="/api/v1/planos/"+recent+"/linhas?exato=true&busca=";
        assertThat(consumer.get(path+"PLAN").get("totalElements").asInt()).isZero();
        var rows=consumer.get(path+"PLAN_A&ordem=-periodo&size=1&page=1");
        assertThat(rows.get("totalElements").asInt()).isEqualTo(3);
        assertThat(rows.get("items").get(0).get("periodo").asText()).isEqualTo("2026-12");
    }

    @Test
    void keyboardPreferenceIsPrivateAndEnabledByDefault() throws Exception {
        String path="/api/v1/preferencias/teclado";
        assertThat(consumer.get(path).get("ativos").asBoolean()).isTrue();
        response(consumer.request("PUT",path,Map.of("ativos",false),false),403);
        response(consumer.request("PUT",path,Map.of("ativos",false),true),200);
        assertThat(consumer.get(path).get("ativos").asBoolean()).isFalse();
        assertThat(admin.get(path).get("ativos").asBoolean()).isTrue();
        response(consumer.request("PUT",path,Map.of(),true),422);
        response(consumer.request("PUT",path,Map.of("ativos",true),true),200);
    }

    @Test
    void tablePreferencesArePrivateAndValidated() throws Exception {
        String path="/api/v1/preferencias/tabelas";
        var filter=Map.of("nome","Arroz","busca","arroz","desde","","ate","","estado","ativo","ordem","-codigo");
        var settings=Map.of("tabela","products","tamanho","25","ordem","-codigo",
                "colunas",List.of(2,1),"ocultas",List.of(1),"filtros",List.of(filter));
        response(consumer.request("PUT",path,settings,false),403);
        response(consumer.request("PUT",path,settings,true),200);
        var result=consumer.get(path).get("products");
        assertThat(result.get("filtros").get(0).get("nome").asText()).isEqualTo("Arroz");
        assertThat(result.get("ocultas").get(0).asInt()).isEqualTo(1);
        assertThat(admin.get(path).has("products")).isFalse();
        var invalid=new java.util.HashMap<String,Object>(settings);
        invalid.put("tamanho","1000");
        response(consumer.request("PUT",path,invalid,true),422);
    }

    @Test
    void overviewPreferencesBelongToTheSignedInUser() throws Exception {
        String path="/api/v1/preferencias/visao";
        var layout=Map.of("ordem",List.of("links","plans"),"ocultos",List.of("summary"),
            "indicadoresOcultos",List.of("service"),"atalhos",List.of("planos"));
        response(consumer.request("PUT",path,layout,false),403);
        response(consumer.request("PUT",path,layout,true),200);
        assertThat(consumer.get(path).get("atalhos").get(0).asText()).isEqualTo("planos");
        assertThat(admin.get(path).get("atalhos").size()).isZero();
        response(consumer.request("PUT",path,Map.of("ordem",List.of(),"ocultos",List.of(),
            "indicadoresOcultos",List.of(),"atalhos",List.of("../conta")),true),422);
        response(consumer.request("PUT",path,Map.of("ordem",List.of(),"ocultos",List.of(),
            "indicadoresOcultos",List.of(),"atalhos",List.of()),true),200);
        assertThat(consumer.get(path).get("ordem").size()).isZero();
    }

    @Test
    void simulationUsesFrozenPlanAndKeepsItsSourceOnRecalculation() throws Exception {
        String original=rev(create());
        response(admin.post(path(original,"ajustes"),adjustment(0)),201);
        submit(original,1);
        String plan=approve(original,2).get("planoId").asText();
        var body=new HashMap<String,Object>(Map.of("execucaoId",execution,"planoOrigemId",plan,
                "nome","Simulação","tipo","PERSONALIZADO","fator","1.2","pressupostos",Map.of("descricao","Teste")));
        var scenario=response(admin.post("/api/v1/cenarios",body),201);
        assertThat(revision(rev(scenario)).get("estado").asText()).isEqualTo("RASCUNHO");
        assertThat(admin.get(path(rev(scenario),"linhas")).get("items").get(0).get("quantidadeFinal").asText()).isEqualTo("144.0000");
        var revised=copy(admin,scenario,rev(scenario),0,"0.9");
        assertThat(admin.get(path(revised.get("id").asText(),"linhas")).get("items").get(0).get("quantidadeFinal").asText()).isEqualTo("108.0000");
        assertThat(consumer.get("/api/v1/planos/"+plan+"/linhas").get("items").get(0).get("quantidade").asText()).isEqualTo("120.0000");
        body.put("planoOrigemId",Long.MAX_VALUE);
        response(admin.post("/api/v1/cenarios",body),422);
    }

    @Test
    void submitsFreezesAndPublishesExactSnapshotOnce()throws Exception {
        var scenario=create();String r=rev(scenario);
        assertThat(revision(r).get("submetidoEm").isNull()).isTrue();
        response(admin.post(path(r,"ajustes"),adjustment(0)),201);
        var submitted=submit(r,1);assertThat(submitted.get("estado").asText()).isEqualTo("EM_REVISAO");assertThat(submitted.get("versao").asInt()).isEqualTo(2);
        assertThat(submitted.get("submetidoEm").isNull()).isFalse();assertThat(submitted.get("decididoEm").isNull()).isTrue();
        response(admin.post(path(r,"ajustes"),adjustment(2)),409);response(admin.post(path(r,"submissao"),version(2)),409);
        var result=approver.post(path(r,"aprovacao"),version(2));var approved=response(result,201);String plan=approved.get("planoId").asText();
        assertThat(result.headers().firstValue("Location")).hasValue("/api/v1/planos/"+plan);
        assertThat(approved.get("versaoAtual").asInt()).isEqualTo(3);
        var header=consumer.get("/api/v1/planos/"+plan);assertThat(header.get("aprovadoPor").asText()).isEqualTo(approverId);
        assertThat(header.get("totalLinhas").asInt()).isEqualTo(6);assertThat(header.get("versaoContrato").asText()).isEqualTo("v1");
        var frozen=revision(r);assertThat(frozen.get("estado").asText()).isEqualTo("APROVADA");assertThat(frozen.get("decididoEm")).isEqualTo(header.get("aprovadoEm"));
        var first=consumer.get("/api/v1/planos/"+plan+"/linhas").get("items").get(0);
        assertThat(first.get("quantidadeBase").asText()).isEqualTo("100.0000");assertThat(first.get("quantidade").asText()).isEqualTo("120.0000");
        var conflict=response(approver.post(path(r,"aprovacao"),version(2)),409);assertThat(conflict.get("currentVersion").asInt()).isEqualTo(3);
        response(approver.post(path(r,"aprovacao"),version(3)),409);response(approver.post(path(r,"devolucao"),Map.of("versaoEsperada",3,"motivo","Tarde")),409);
        assertThat(count("plano_publicado",r)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM evento_revisao WHERE revisao_id=? AND tipo='APROVACAO'",Long.class,Long.valueOf(r))).isEqualTo(1);
        // An approved revision can seed a new draft, without changing its published plan.
        var child=copy(planner,scenario,r,3,null);assertThat(child.get("estado").asText()).isEqualTo("RASCUNHO");assertThat(child.get("submetidoEm").isNull()).isTrue();
        var childEdit=new HashMap<String,Object>(adjustment(0));childEdit.put("quantidade","999");
        response(planner.post(path(child.get("id").asText(),"ajustes"),childEdit),201);
        assertThat(consumer.get("/api/v1/planos/"+plan+"/linhas").get("items").get(0)).isEqualTo(first);
    }
    @Test
    void returnsWithReasonAndCorrectsInANewRevision()throws Exception {
        var scenario=create();String r=rev(scenario);submit(r,0);
        for(String reason:List.of(""," \t\n ","\u00a0","x".repeat(1001))) {
            response(approver.post(path(r,"devolucao"),Map.of("versaoEsperada",1,"motivo",reason)),422);
        }
        var returned=response(approver.post(path(r,"devolucao"),Map.of("versaoEsperada",1,"motivo"," Rever campanha. ")),200);
        assertThat(admin.get(INBOX).get("items").get(0).get("chave").asText()).isEqualTo("DEVOLUCAO-"+r);
        assertThat(planner.get(INBOX).toString()).doesNotContain("DEVOLUCAO-"+r+"\"");
        assertThat(returned.get("estado").asText()).isEqualTo("DEVOLVIDA");assertThat(returned.get("versao").asInt()).isEqualTo(2);
        assertThat(returned.get("decididoEm").isNull()).isFalse();
        assertThat(jdbc.queryForObject("SELECT motivo FROM evento_revisao WHERE revisao_id=? AND tipo='DEVOLUCAO'",String.class,Long.valueOf(r))).isEqualTo("Rever campanha.");
        response(admin.post(path(r,"ajustes"),adjustment(2)),409);response(admin.post(path(r,"submissao"),version(2)),409);response(approver.post(path(r,"aprovacao"),version(2)),409);
        var child=copy(planner,scenario,r,2,null);String corrected=child.get("id").asText();
        response(planner.post(path(corrected,"ajustes"),adjustment(0)),201);submit(corrected,1);approve(corrected,2);
        assertThat(revision(r)).isEqualTo(returned);assertThat(count("plano_publicado",r)).isZero();assertThat(count("plano_publicado",corrected)).isEqualTo(1);
    }
    @Test
    void adminDoesNotBypassApprovalAndCreatorCannotDecideEvenWithApproverRole()throws Exception {
        String r=rev(create(dual,execution));submit(r,0);
        response(admin.post(path(r,"aprovacao"),version(1)),403);
        response(dual.post(path(r,"aprovacao"),version(1)),403);
        response(dual.post(path(r,"devolucao"),Map.of("versaoEsperada",1,"motivo","Rever")),403);
        assertThat(revision(r).get("versao").asInt()).isEqualTo(1);assertThat(count("evento_revisao",r)).isEqualTo(2);
        approve(r,1);
    }
    @Test
    void anAuthorOfLocalAdjustmentsCannotDecide()throws Exception {
        String r=rev(create());var adjusted=response(dual.post(path(r,"ajustes"),adjustment(0)),201);
        assertThat(adjusted.get("ajuste").get("autorId").asText()).isEqualTo(dualId);submit(r,1);
        response(dual.post(path(r,"aprovacao"),version(2)),403);
        response(dual.post(path(r,"devolucao"),Map.of("versaoEsperada",2,"motivo","Rever")),403);
        approve(r,2);
    }
    @Test
    void inheritedAdjustmentsAlsoPreventApprovalAcrossMultipleCopies()throws Exception {
        var scenario=create();String root=rev(scenario);response(dual.post(path(root,"ajustes"),adjustment(0)),201);
        var child=copy(planner,scenario,root,1,null);var grandchild=copy(admin,scenario,child.get("id").asText(),0,null);String r=grandchild.get("id").asText();submit(r,0);
        assertThat(dual.get(INBOX).toString()).doesNotContain("APROVACAO-"+r+"\"");
        assertThat(other.get(INBOX).get("items").get(0).get("chave").asText()).isEqualTo("APROVACAO-"+r);
        assertThat(grandchild.get("totalAjustesLocais").asInt()).isZero();
        response(dual.post(path(r,"aprovacao"),version(1)),403);approve(r,1);
    }
    @Test
    void ignoresAdjustmentsAfterCopyAndRespectsFactorResetBoundaries()throws Exception {
        var scenario=create();String root=rev(scenario);String child=copy(planner,scenario,root,0,null).get("id").asText();
        response(dual.post(path(root,"ajustes"),adjustment(0)),201);
        submit(child,0);response(dual.post(path(child,"aprovacao"),version(1)),201);
        String reset=copy(planner,scenario,root,1,"1.2").get("id").asText();submit(reset,0);
        response(dual.post(path(reset,"aprovacao"),version(1)),201);
    }
    @Test
    void concurrentApprovalsPublishExactlyOnePlan()throws Exception {
        String r=rev(create());submit(r,0);var pool=Executors.newFixedThreadPool(2);var start=new CountDownLatch(1);
        try {
            var first=pool.submit(()->{start.await();return approver.post(path(r,"aprovacao"),version(1)).statusCode();});
            var second=pool.submit(()->{start.await();return other.post(path(r,"aprovacao"),version(1)).statusCode();});
            start.countDown();assertThat(List.of(first.get(),second.get())).containsExactlyInAnyOrder(201,409);
        } finally { pool.shutdownNow(); }
        assertThat(count("plano_publicado",r)).isEqualTo(1);assertThat(count("linha_plano",r)).isEqualTo(6);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM evento_revisao WHERE revisao_id=? AND tipo='APROVACAO'",Long.class,Long.valueOf(r))).isEqualTo(1);
    }
    @Test
    void concurrentApprovalAndReturnHaveOnlyOneDecision()throws Exception {
        String r=rev(create());submit(r,0);var pool=Executors.newFixedThreadPool(2);var start=new CountDownLatch(1);
        try {
            var a=pool.submit(()->{start.await();return approver.post(path(r,"aprovacao"),version(1)).statusCode();});
            var b=pool.submit(()->{start.await();return other.post(path(r,"devolucao"),Map.of("versaoEsperada",1,"motivo","Rever")).statusCode();});
            start.countDown();var statuses=List.of(a.get(),b.get());
            assertThat(statuses.stream().filter(s->s==409).count()).isEqualTo(1);assertThat(statuses).anyMatch(s->s==200 || s==201);
        } finally { pool.shutdownNow(); }
        String state=revision(r).get("estado").asText();assertThat(state).isIn("APROVADA","DEVOLVIDA");
        assertThat(count("plano_publicado",r)).isEqualTo(state.equals("APROVADA")?1:0);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM evento_revisao WHERE revisao_id=? AND tipo IN ('APROVACAO','DEVOLUCAO')",Long.class,Long.valueOf(r))).isEqualTo(1);
    }
    @Test
    void adjustmentAndSubmissionCannotCrossTheFreezeBoundary()throws Exception {
        String r=rev(create());var pool=Executors.newFixedThreadPool(2);var start=new CountDownLatch(1);
        try {
            var a=pool.submit(()->{start.await();return planner.post(path(r,"ajustes"),adjustment(0)).statusCode();});
            var b=pool.submit(()->{start.await();return admin.post(path(r,"submissao"),version(0)).statusCode();});
            start.countDown();int adjusted=a.get(),submitted=b.get();
            assertThat(List.of(adjusted,submitted).stream().filter(s->s==409).count()).isEqualTo(1);
            assertThat(revision(r).get("versao").asInt()).isEqualTo(1);
            if(submitted==200) { assertThat(revision(r).get("estado").asText()).isEqualTo("EM_REVISAO");assertThat(count("ajuste",r)).isZero(); }
            else { assertThat(adjusted).isEqualTo(201);assertThat(revision(r).get("estado").asText()).isEqualTo("RASCUNHO");assertThat(count("ajuste",r)).isEqualTo(1); }
        } finally { pool.shutdownNow(); }
    }
    @Test
    void failedSnapshotRollsBackApprovalStateEventAndPlanThenAllowsRetry()throws Exception {
        String r=rev(create());submit(r,0);
        jdbc.execute("ALTER TABLE linha_plano ADD CONSTRAINT test_plan_rollback CHECK (revisao_id<>"+Long.parseLong(r)+" OR quantidade_aprovada<0)");
        // The artificial storage failure is a server error, not a business/version conflict.
        try { response(approver.post(path(r,"aprovacao"),version(1)),500); }
        finally { jdbc.execute("ALTER TABLE linha_plano DROP CHECK test_plan_rollback"); }
        var unchanged=revision(r);assertThat(unchanged.get("estado").asText()).isEqualTo("EM_REVISAO");assertThat(unchanged.get("versao").asInt()).isEqualTo(1);
        assertThat(unchanged.get("decididoEm").isNull()).isTrue();assertThat(count("plano_publicado",r)).isZero();assertThat(count("linha_plano",r)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM evento_revisao WHERE revisao_id=? AND tipo='APROVACAO'",Long.class,Long.valueOf(r))).isZero();approve(r,1);
    }
    @Test
    void csvMatchesEveryApiPageEscapesTextAndUsesImmutableSnapshot()throws Exception {
        long source=newExecution(1,69);String r=rev(create(admin,source));submit(r,0);String plan=approve(r,1).get("planoId").asText();
        var api=new ArrayList<JsonNode>();
        for(int page=0;page<2;page++) { for(var line:consumer.get("/api/v1/planos/"+plan+"/linhas?size=200&page="+page).get("items")) { api.add(line); } }
        assertThat(api).hasSize(213);
        var csv=consumer.request("GET","/api/v1/planos/"+plan+"/exportacao.csv",null,false);assertThat(csv.statusCode()).isEqualTo(200);
        assertThat(csv.headers().firstValue("Content-Type").orElse("")).contains("text/csv","UTF-8");
        assertThat(csv.headers().firstValue("Content-Disposition").orElse("")).contains("plano-"+plan+".csv");
        try(var parser=CSVFormat.DEFAULT.builder().setDelimiter(';').setHeader().setSkipHeaderRecord(true).get().parse(new StringReader(csv.body()))) {
            assertThat(parser.getHeaderNames()).containsExactly("plano_id","produto","periodo","unidade","quantidade_base","quantidade");
            var rows=parser.getRecords();assertThat(rows).hasSize(api.size());
            for(int i=0;i<rows.size();i++) {
                var line=api.get(i);assertThat(rows.get(i).toList()).containsExactly(plan,line.get("produto").asText(),line.get("periodo").asText(),line.get("unidade").asText(),line.get("quantidadeBase").asText(),line.get("quantidade").asText());
            }
        }
        assertThat(api).anyMatch(l->l.get("unidade").asText().equals(UNIT));
        // Out-of-band changes in fixtures prove that downloads don't re-read mutable sources.
        jdbc.update("UPDATE produto SET codigo='CHANGED_CODE',unidade='changed' WHERE id=?",zero);
        jdbc.update("UPDATE linha_previsao SET quantidade_base=999 WHERE execucao_id=?",source);
        jdbc.update("UPDATE linha_cenario SET quantidade_final=999 WHERE revisao_id=?",Long.valueOf(r));
        try { assertThat(consumer.request("GET","/api/v1/planos/"+plan+"/exportacao.csv",null,false).body()).isEqualTo(csv.body()); }
        finally { jdbc.update("UPDATE produto SET codigo='PLAN_Z',unidade=? WHERE id=?",UNIT,zero); }
    }

    @Test
    void exportedLegacySnapshotCannotInjectSpreadsheetFormulas() throws Exception {
        String revision = rev(create());
        submit(revision, 0);
        String plan = approve(revision, 1).get("planoId").asText();
        jdbc.update("UPDATE linha_plano SET codigo_produto='-1+1',unidade='=1+1' WHERE plano_id=? AND produto_id=?", Long.valueOf(plan), product);
        var csv = consumer.request("GET", "/api/v1/planos/" + plan + "/exportacao.csv", null, false);
        assertThat(csv.statusCode()).isEqualTo(200);
        try (var parser = CSVFormat.DEFAULT.builder().setDelimiter(';').setHeader().setSkipHeaderRecord(true).get().parse(new StringReader(csv.body()))) {
            var rows = parser.getRecords();
            assertThat(rows).filteredOn(row -> row.get("produto").equals("'-1+1")).hasSize(3)
                    .allSatisfy(row -> assertThat(row.get("unidade")).isEqualTo("'=1+1"));
        }
        assertThat(consumer.get("/api/v1/planos/" + plan + "/linhas").toString()).contains("=1+1").doesNotContain("'=1+1");
    }
    @Test
    void enforcesRolesCsrfReadOnlyPlansAndValidationWithoutExposingDrafts()throws Exception {
        String draft=rev(create());String r=rev(create());submit(r,0);String plan=approve(r,1).get("planoId").asText();
        response(new Browser().request("GET","/api/v1/planos",null,false),401);
        assertThat(new Browser().request("GET","/api/v1/planos/"+plan+"/exportacao.csv",null,false).statusCode()).isEqualTo(401);
        response(consumer.request("GET","/api/v1/revisoes/"+draft,null,false),403);
        for(Browser denied:List.of(consumer,commercial,approver)) { response(denied.post(path(draft,"submissao"),version(0)),403); }
        response(planner.post(path(draft,"aprovacao"),version(0)),403);
        response(admin.request("POST",path(draft,"submissao"),version(0),false),403);
        for(Browser reader:List.of(admin,planner,approver,consumer,commercial)) { assertThat(reader.get("/api/v1/planos/"+plan).get("id").asText()).isEqualTo(plan); }
        for(var item:consumer.get("/api/v1/planos?size=200").get("items")) { assertThat(item.get("revisaoId").asText()).isNotEqualTo(draft); }
        response(admin.request("DELETE","/api/v1/planos/"+plan,null,true),403);response(admin.request("PATCH","/api/v1/planos/"+plan,Map.of("quantidade","1"),true),403);
        response(admin.post(path(draft,"submissao"),Map.of()),422);response(admin.post(path(draft,"submissao"),version(-1)),422);
        response(admin.post(path("999999999","submissao"),version(0)),404);
        response(consumer.request("GET","/api/v1/planos?size=201",null,false),422);
        response(consumer.request("GET","/api/v1/planos/"+plan+"/linhas?page=-1",null,false),422);
        assertThat(consumer.get("/api/v1/planos/"+plan+"/linhas?size=1").get("totalPages").asInt()).isEqualTo(6);
        for(String suffix:List.of("","/linhas","/exportacao.csv")) { response(consumer.request("GET","/api/v1/planos/999999999"+suffix,null,false),404); }
    }
    @Test
    void rejectsMissingCellsBeforeSubmissionAndApproval()throws Exception {
        String incomplete=rev(create());jdbc.update("DELETE FROM linha_cenario WHERE revisao_id=? AND produto_id=? AND periodo='2026-11-01'",Long.valueOf(incomplete),product);
        response(admin.post(path(incomplete,"submissao"),version(0)),409);assertThat(revision(incomplete).get("versao").asInt()).isZero();
        String submitted=rev(create());submit(submitted,0);jdbc.update("DELETE FROM linha_cenario WHERE revisao_id=?",Long.valueOf(submitted));
        response(approver.post(path(submitted,"aprovacao"),version(1)),409);assertThat(count("plano_publicado",submitted)).isZero();
    }

    @Test
    void monthlyCycleUsesLinkedEvidenceAndFreezesOnClosure() throws Exception {
        String base="/api/v1/ciclos";
        var month=Map.of("mes","2031-02");
        response(consumer.request("GET",base,null,false),403);
        response(commercial.post(base,month),403);
        String id=response(planner.post(base,month),201).get("id").asText();
        String path=base+"/"+id;
        response(admin.post(base,month),409);
        assertThat(admin.get(path).get("etapas").size()).isEqualTo(7);
        assertThat(admin.get("/api/v1/agenda?dia=2031-02-01").toString()).contains("CICLO");
        var edit=Map.of("versao",0,"prazo","2020-01-01","iniciada",true,"nota","Teste","responsavelId",approverId);
        response(approver.request("PUT",path+"/etapas/1",edit,true),403);
        response(planner.request("PUT",path+"/etapas/1",edit,true),204);
        response(admin.request("PUT",path+"/etapas/1",edit,true),409);
        assertThat(approver.get("/api/v1/notificacoes").toString()).contains("CICLOATRASO");
        response(admin.post(path+"/encerrar",Map.of("versao",1)),409);
        String r=rev(create());
        submit(r,0);
        String plan=approve(r,1).get("planoId").asText();
        jdbc.update("INSERT INTO compromisso(titulo,dia,categoria,responsavel,notas,concluido,criado_por) VALUES ('Ciclo teste','2031-02-21','REUNIAO','Ana','',1,?)",approverId);
        long meeting=jdbc.queryForObject("SELECT id FROM compromisso WHERE titulo='Ciclo teste'",Long.class);
        response(admin.request("PUT",path+"/origem",Map.of("versao",1,"planoId",plan,"reuniaoId",meeting),true),204);
        var board=admin.get(path);
        assertThat(board.get("ciclo").get("loteId").asLong()).isEqualTo(lot);
        assertThat(board.get("etapas").get(5).get("feita").asBoolean()).isTrue();
        assertThat(board.get("etapas").get(3).get("feita").asBoolean()).isFalse();
        jdbc.update("INSERT INTO capacidade_plano(plano_id,configuracao,versao,atualizado_por) VALUES (?,'{}',1,?)",plan,approverId);
        jdbc.update("INSERT INTO orcamento_plano(plano_id,parametros,versao,autor_id) VALUES (?,'{}',1,?)",plan,approverId);
        jdbc.update("INSERT INTO politica_stock(plano_id,produto_id,inicio,saldo,prazo,reserva,cobertura,versao,autor_id) SELECT plano_id,produto_id,min(periodo),0,1,1,1,1,? FROM linha_plano WHERE plano_id=? GROUP BY plano_id,produto_id",approverId,plan);
        response(admin.post(path+"/encerrar",Map.of("versao",2)),204);
        jdbc.update("UPDATE compromisso SET concluido=0 WHERE id=?",meeting);
        assertThat(admin.get(path).get("etapas").get(5).get("feita").asBoolean()).isTrue();
        response(admin.post(path+"/encerrar",Map.of("versao",3)),409);
    }

    @Test
    void segmentationIsInternalAndUsesOnlyObservationsAvailableAtForecastTime() throws Exception {
        String revision=rev(create());
        submit(revision,0);
        String plan=approve(revision,1).get("planoId").asText();
        String path="/api/v1/abcxyz/"+plan;
        response(consumer.request("GET",path,null,false),403);
        response(consumer.request("GET","/api/v1/abcxyz",null,false),403);
        response(admin.request("GET",path+"?meses=7",null,false),400);
        assertThat(planner.get("/api/v1/abcxyz").isArray()).isTrue();
        for(int i=0;i<7;i++) {
            jdbc.update("INSERT INTO observacao(lote_id,produto_id,periodo,tipo,quantidade,disponivel_em) VALUES (?,?,?,'VENDAS',100,?)",
                lot,product,LocalDate.of(2026,10,1).minusMonths(i),i==6?"2027-01-01":"2026-11-01");
        }
        var missing=commercial.get(path).get("produtos").get(0);
        assertThat(missing.get("registos").asInt()).isEqualTo(6);
        assertThat(missing.get("xyz").isNull()).isTrue();
        assertThat(missing.get("abc").isNull()).isTrue();
        response(planner.request("GET",path+"?simulacao=-1",null,false),400);
        var simulation=planner.get(path+"?meses=6&simulacao=2.5");
        assertThat(simulation.get("total").asDouble()).isEqualTo(825);
        assertThat(simulation.get("versao").asLong()).isZero();
        assertThat(planner.get(path).get("produtos").get(0).get("abc").isNull()).isTrue();
        var price=Map.of("preco",10,"custo",5,"armazenagem",0);
        var budget=Map.of("fixos",0,"encomenda",0,"suplemento",0,"produtos",Map.of(""+product,price,""+zero,price));
        response(admin.request("PUT","/api/v1/financeiro/"+plan,Map.of("versao",0,"parametros",budget),true),200);
        var analysis=approver.get(path+"?meses=6");
        assertThat(analysis.get("total").asDouble()).isEqualTo(1650);
        var first=analysis.get("produtos").get(0);
        assertThat(first.get("abc").asText()).isEqualTo("A");
        assertThat(first.get("xyz").asText()).isEqualTo("X");
    }
}
