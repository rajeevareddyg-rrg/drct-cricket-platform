package com.drct.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
class WebSecurity {
    @Bean PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean UserDetailsService users(JdbcClient db) {
        return username -> db.sql("""
                SELECT username,password_hash,role,enabled FROM app_user WHERE username = ?
                """).param(username).query((row, number) -> User.withUsername(row.getString("username"))
                        .password(row.getString("password_hash")).roles(row.getString("role"))
                        .disabled(!row.getBoolean("enabled")).build()).optional()
                .orElseThrow(() -> new UsernameNotFoundException("Unknown user"));
    }

    @Bean ApplicationRunner bootstrap(JdbcClient db, PasswordEncoder encoder,
            @Value("${DRCT_ADMIN_PASSWORD:}") String password,
            @Value("${DRCT_DEMO_RESET_ADMIN:false}") boolean resetAdmin, Environment environment) {
        return args -> {
            if (resetAdmin && environment.acceptsProfiles(Profiles.of("demo")) && !password.isEmpty()) {
                db.sql("""
                        SELECT password_hash FROM app_user
                        WHERE username = 'admin' AND role = 'SUPER_ADMIN' AND enabled
                        """).query(String.class).optional().filter(hash -> !encoder.matches(password, hash))
                        .ifPresent(hash -> db.sql("""
                                UPDATE app_user SET password_hash = ?
                                WHERE username = 'admin' AND role = 'SUPER_ADMIN' AND enabled AND password_hash = ?
                                """).param(encoder.encode(password)).param(hash).update());
            }
            if (!password.isEmpty() && !db.sql("""
                    SELECT EXISTS (SELECT 1 FROM app_user WHERE username = 'admin')
                    """).query(Boolean.class).single()) {
                db.sql("""
                        INSERT INTO app_user(username,password_hash,role) VALUES ('admin',?,'SUPER_ADMIN')
                        ON CONFLICT (username) DO NOTHING
                        """).param(encoder.encode(password)).update();
            }
        };
    }

    @Bean SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http.authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/v1/public/**", "/api/v1/session/csrf", "/actuator/health",
                        "/", "/index.html", "/assets/**", "/hero.webp", "/error").permitAll()
                .requestMatchers("/api/v1/users/**").hasRole("SUPER_ADMIN")
                .requestMatchers("/api/v1/finance/**").hasAnyRole("SUPER_ADMIN", "ADMIN", "FINANCE_MANAGER")
                .requestMatchers("/api/v1/team/**").hasAnyRole("SUPER_ADMIN", "ADMIN", "CAPTAIN")
                .requestMatchers("/api/v1/me/live-player", "/api/v1/me/live-player/**").hasRole("PLAYER")
                .requestMatchers("/api/v1/me/**", "/api/v1/session").authenticated()
                .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").hasRole("SUPER_ADMIN")
                .anyRequest().denyAll())
                .exceptionHandling(errors -> errors.authenticationEntryPoint((req,res,ex) -> res.setStatus(401)))
                .formLogin(login -> login.loginPage("/").loginProcessingUrl("/api/v1/session/login")
                        .successHandler((req,res,auth) -> res.setStatus(204))
                        .failureHandler((req,res,ex) -> res.setStatus(401)).permitAll())
                .logout(logout -> logout.logoutUrl("/api/v1/session/logout")
                        .logoutSuccessHandler((req,res,auth) -> res.setStatus(204)))
                .build();
    }
}
