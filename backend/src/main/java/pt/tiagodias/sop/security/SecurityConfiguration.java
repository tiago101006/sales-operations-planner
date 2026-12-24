package pt.tiagodias.sop.security;

import pt.tiagodias.sop.audit.Activity;
import java.util.List;
import org.springframework.http.HttpMethod;
import jakarta.servlet.DispatcherType;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.*;
import org.springframework.security.authentication.*;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.session.*;
import org.springframework.security.web.context.*;
import org.springframework.security.web.csrf.*;
import org.springframework.security.web.savedrequest.NullRequestCache;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import pt.tiagodias.sop.identity.UtilizadorRepository;

@Configuration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
public class SecurityConfiguration {
    @Bean
    AuthenticationManager authenticationManager(UserDetailsService users, PasswordEncoder encoder) {
        var provider = new DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(encoder);
        // Check account status after BCrypt so disabled accounts do not return early.
        provider.setPreAuthenticationChecks(user -> {});
        provider.setPostAuthenticationChecks(new AccountStatusUserDetailsChecker());
        return new ProviderManager(provider);
    }

    @Bean
    SecurityContextRepository securityContextRepository() { return new HttpSessionSecurityContextRepository(); }

    @Bean
    CsrfTokenRepository csrfTokenRepository() { return new HttpSessionCsrfTokenRepository(); }

    @Bean
    SessionAuthenticationStrategy loginSessionStrategy(CsrfTokenRepository csrf) {
        return new CompositeSessionAuthenticationStrategy(List.of(
                new ChangeSessionIdAuthenticationStrategy(), new CsrfAuthenticationStrategy(csrf)));
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, SecurityContextRepository context, CsrfTokenRepository csrf,
                                          UtilizadorRepository users, LoginThrottle throttle, org.springframework.jdbc.core.JdbcTemplate db) throws Exception {
        return http
                .addFilterBefore(new LoginRequestFilter(throttle), CsrfFilter.class)
                .addFilterBefore(new CurrentAccountFilter(users, context), AuthorizationFilter.class)
                .addFilterAfter(new RequestLimitsFilter(), AuthorizationFilter.class)
                .csrf(config -> config.csrfTokenRepository(csrf))
                .securityContext(config -> config.securityContextRepository(context))
                .requestCache(config -> config.requestCache(new NullRequestCache()))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .headers(headers -> headers
                        .referrerPolicy(policy -> policy.policy(ReferrerPolicy.NO_REFERRER))
                        .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()"))
                        .addHeaderWriter(new StaticHeadersWriter("Cross-Origin-Opener-Policy", "same-origin"))
                        .addHeaderWriter(new StaticHeadersWriter("Cross-Origin-Resource-Policy", "same-origin"))
                        .addHeaderWriter(new StaticHeadersWriter("X-Permitted-Cross-Domain-Policies", "none"))
                        .contentSecurityPolicy(csp -> csp.policyDirectives(
                                "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'")))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, "/", "/index.html", "/assets/**").permitAll()
                        .requestMatchers("/api/v1/status", "/actuator/health", "/actuator/health/**", "/api/v1/auth/csrf", "/api/v1/auth/login", "/api/v1/auth/ativacao").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/abcxyz", "/api/v1/abcxyz/*", "/api/v1/capacidade/*","/api/v1/stocks","/api/v1/stocks/*","/api/v1/financeiro/*").hasAnyRole("ADMIN","PLANEADOR","COMERCIAL","APROVADOR")
                        .requestMatchers(HttpMethod.PUT, "/api/v1/capacidade/*","/api/v1/stocks/*","/api/v1/stocks/*/regras","/api/v1/financeiro/*").hasAnyRole("ADMIN","PLANEADOR")
                        .requestMatchers(HttpMethod.GET, "/api/v1/reunioes/**").hasAnyRole("ADMIN","PLANEADOR","COMERCIAL","APROVADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/reunioes/*/decisoes", "/api/v1/reunioes/*/tarefas").hasAnyRole("ADMIN","PLANEADOR")
                        .requestMatchers(HttpMethod.PUT, "/api/v1/reunioes/*/tarefas/*").hasAnyRole("ADMIN","PLANEADOR","COMERCIAL","APROVADOR")
                        .requestMatchers(HttpMethod.GET, "/api/v1/ciclos/**").hasAnyRole("ADMIN","PLANEADOR","COMERCIAL","APROVADOR")
                        .requestMatchers(HttpMethod.PUT, "/api/v1/ciclos/*/etapas/*").hasAnyRole("ADMIN","PLANEADOR","COMERCIAL","APROVADOR")
                        .requestMatchers("/api/v1/ciclos/**").hasAnyRole("ADMIN","PLANEADOR")
                        .requestMatchers(HttpMethod.GET, "/api/v1/atividade", "/api/v1/atividade/exportacao.csv").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/preferencias/tabelas", "/api/v1/preferencias/teclado").authenticated()
                        .requestMatchers(HttpMethod.PUT, "/api/v1/preferencias/tabelas", "/api/v1/preferencias/teclado").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/preferencias/visao").authenticated()
                        .requestMatchers(HttpMethod.PUT, "/api/v1/preferencias/visao").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/agenda").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/agenda").hasAnyRole("ADMIN","PLANEADOR")
                        .requestMatchers(HttpMethod.PUT, "/api/v1/agenda/*").hasAnyRole("ADMIN","PLANEADOR")
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/agenda/*").hasAnyRole("ADMIN","PLANEADOR")
                        .requestMatchers(HttpMethod.GET, "/api/v1/notificacoes").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/notificacoes/leituras").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/me", "/api/v1/auth/foto").authenticated()
                        .requestMatchers(HttpMethod.PUT, "/api/v1/auth/foto").authenticated()
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/auth/foto").authenticated()
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/auth/password").authenticated()
                        .requestMatchers("/api/v1/utilizadores", "/api/v1/utilizadores/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/avaliacoes", "/api/v1/avaliacoes/**").hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR", "CONSUMIDOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/avaliacoes").hasAnyRole("ADMIN", "PLANEADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/avaliacoes/*/analise-inteligente").hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR", "CONSUMIDOR")
                        .requestMatchers("/api/v1/avaliacoes", "/api/v1/avaliacoes/**").denyAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/revisoes/*/submissao").hasAnyRole("ADMIN", "PLANEADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/revisoes/*/aprovacao", "/api/v1/revisoes/*/devolucao").hasRole("APROVADOR")
                        .requestMatchers(HttpMethod.PUT, "/api/v1/planos/preferencias").hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR", "CONSUMIDOR")
                        .requestMatchers(HttpMethod.GET, "/api/v1/planos", "/api/v1/planos/**").hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR", "CONSUMIDOR")
                        .requestMatchers("/api/v1/planos", "/api/v1/planos/**").denyAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/cenarios", "/api/v1/cenarios/**", "/api/v1/revisoes", "/api/v1/revisoes/**", "/api/v1/comparacao-cenarios")
                            .hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/cenarios", "/api/v1/cenarios/*/revisoes", "/api/v1/revisoes/*/ajustes","/api/v1/revisoes/*/ajustes/lote").hasAnyRole("ADMIN", "PLANEADOR")
                        .requestMatchers("/api/v1/cenarios", "/api/v1/cenarios/**", "/api/v1/revisoes", "/api/v1/revisoes/**", "/api/v1/comparacao-cenarios").denyAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/backtests", "/api/v1/backtests/**").hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/backtests").hasAnyRole("ADMIN", "PLANEADOR")
                        .requestMatchers("/api/v1/backtests", "/api/v1/backtests/**").denyAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/execucoes-previsao", "/api/v1/execucoes-previsao/**").hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/execucoes-previsao").hasAnyRole("ADMIN", "PLANEADOR")
                        .requestMatchers("/api/v1/execucoes-previsao", "/api/v1/execucoes-previsao/**").denyAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/lotes", "/api/v1/lotes/**").hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/lotes").hasAnyRole("ADMIN", "PLANEADOR")
                        .requestMatchers("/api/v1/lotes", "/api/v1/lotes/**").denyAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/pesquisa", "/api/v1/produtos", "/api/v1/produtos/**")
                            .hasAnyRole("ADMIN", "PLANEADOR", "COMERCIAL", "APROVADOR", "CONSUMIDOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/produtos").hasAnyRole("ADMIN", "PLANEADOR")
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/produtos/*").hasAnyRole("ADMIN", "PLANEADOR")
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/produtos/*").hasRole("ADMIN")
                        .requestMatchers("/api/v1/produtos", "/api/v1/produtos/**").denyAll()
                        .anyRequest().denyAll())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((req, res, ex) -> SecurityErrors.write(res, 401, "AUTHENTICATION_REQUIRED", "Autenticação necessária."))
                        .accessDeniedHandler((req, res, ex) -> SecurityErrors.write(res, 403, "ACCESS_DENIED", "Acesso recusado ou token CSRF inválido.")))
                .logout(logout -> logout.logoutUrl("/api/v1/auth/logout")
                        .invalidateHttpSession(true).clearAuthentication(true).deleteCookies("JSESSIONID")
                        .logoutSuccessHandler((req, res, auth) -> {
                            if (auth!=null) users.findByEmail(auth.getName()).ifPresent(user ->
                                    Activity.account(db,user.getId(),"Sessão terminada"));
                            res.setStatus(204);
                        }))
                .build();
    }
}
