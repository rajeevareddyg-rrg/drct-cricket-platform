package com.drct.team;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class TeamApi {
    private final JdbcClient db;
    TeamApi(JdbcClient db) { this.db = db; }

    record Player(long id, String name, String role) {}
    record Fixture(long id, String opponent, String venue, OffsetDateTime startsAt, String format, String status, String result) {}
    record NewPlayer(@NotBlank @Size(max=100) String name, @NotBlank @Size(max=60) String role) {}
    record NewFixture(@NotBlank @Size(max=100) String opponent, @NotBlank @Size(max=150) String venue,
            @NotNull OffsetDateTime startsAt, @NotBlank @Size(max=30) String format,
            @Min(0) @Max(1000000000) long costPaise) {}
    record Result(@NotBlank @Size(max=200) String result) {}

    @GetMapping("/public/squad")
    List<Player> squad() {
        return db.sql("SELECT id,name,role FROM player WHERE active ORDER BY name LIMIT 200").query(Player.class).list();
    }

    @GetMapping("/public/fixtures")
    List<Fixture> fixtures() {
        return db.sql("SELECT id,opponent,venue,starts_at,format,status,result FROM fixture ORDER BY starts_at DESC LIMIT 200")
                .query(Fixture.class).list();
    }

    @PostMapping("/team/players")
    long player(@Valid @RequestBody NewPlayer player) {
        return db.sql("INSERT INTO player(name,role) VALUES (?,?) RETURNING id")
                .params(player.name().strip(), player.role().strip()).query(Long.class).single();
    }

    @PostMapping("/team/fixtures")
    long fixture(@Valid @RequestBody NewFixture fixture) {
        return db.sql("INSERT INTO fixture(opponent,venue,starts_at,format,cost_paise) VALUES (?,?,?,?,?) RETURNING id")
                .params(fixture.opponent(), fixture.venue(), fixture.startsAt(), fixture.format(), fixture.costPaise())
                .query(Long.class).single();
    }

    @PostMapping("/team/fixtures/{id}/result")
    void result(@PathVariable long id, @Valid @RequestBody Result result) {
        int changed = db.sql("UPDATE fixture SET status='COMPLETED',result=? WHERE id=? AND status='SCHEDULED'")
                .params(result.result(), id).update();
        if (changed != 1) throw new IllegalArgumentException("Select a scheduled fixture");
    }
}
