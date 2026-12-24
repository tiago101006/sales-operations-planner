package pt.tiagodias.sop.security;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;

class SecuritySettingsTests {
    private final ApplicationContextRunner config = new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withPropertyValues("spring.config.import=", "MYSQL_HOST=db.test",
                    "MYSQL_DATABASE=test", "MYSQL_PORT=3306", "SESSION_COOKIE_SECURE=false");

    @Test
    void localDefaultsProtectSessionsAndErrorDetails() {
        config.run(context -> {
            var env = context.getEnvironment();
            assertThat(env.getProperty("server.address")).isEqualTo("127.0.0.1");
            assertThat(env.getProperty("server.servlet.session.tracking-modes")).isEqualTo("cookie");
            assertThat(env.getProperty("server.servlet.session.cookie.http-only")).isEqualTo("true");
            assertThat(env.getProperty("server.servlet.session.cookie.same-site")).isEqualTo("lax");
            for (String field : new String[]{"path", "message", "stacktrace", "binding-errors"}) {
                assertThat(env.getProperty("spring.web.error.include-" + field)).isEqualTo("never");
            }
        });
    }

    @Test
    void productionUsesSecureCookiesAndVerifiesDatabaseIdentity() {
        config.withPropertyValues("spring.profiles.active=prod").run(context -> {
            var env = context.getEnvironment();
            assertThat(env.getProperty("server.servlet.session.cookie.secure")).isEqualTo("true");
            assertThat(env.getProperty("spring.datasource.url"))
                    .startsWith("jdbc:mysql://db.test:3306/test?")
                    .contains("sslMode=VERIFY_IDENTITY", "allowPublicKeyRetrieval=false");
        });
    }
}
