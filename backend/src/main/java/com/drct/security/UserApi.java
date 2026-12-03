package com.drct.security;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/users")
class UserApi {
    private final JdbcClient db;
    private final PasswordEncoder encoder;

    UserApi(JdbcClient db, PasswordEncoder encoder) {
        this.db = db;
        this.encoder = encoder;
    }

    enum Role { ADMIN, CAPTAIN, FINANCE_MANAGER, PLAYER }
    record Account(@NotBlank @Pattern(regexp="[a-zA-Z0-9_.@-]{3,100}") String username,
            @NotBlank @Size(min=16,max=72) String password, @NotNull Role role, Long playerId) {}

    @PostMapping
    void create(@Valid @RequestBody Account account) {
        if (account.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalArgumentException("Password exceeds 72 bytes");
        }
        if ((account.role() == Role.PLAYER) != (account.playerId() != null)) {
            throw new IllegalArgumentException("Provide a player ID only for a player account");
        }
        db.sql("INSERT INTO app_user(username,password_hash,role,player_id) VALUES (:name,:password,:role,:player)")
                .param("name",account.username()).param("password",encoder.encode(account.password()))
                .param("role",account.role().name()).param("player",account.playerId()).update();
    }
}
