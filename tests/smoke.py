"""Run against a freshly initialized disposable database and application."""
import concurrent.futures
import http.cookiejar
import json
import os
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE = os.environ.get("DRCT_BASE_URL", "http://localhost:8080")
PASSWORD = os.environ["DRCT_ADMIN_PASSWORD"]

class Client:
    def __init__(self):
        self.http = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )

    def request(self, path, data=None, expected=200):
        headers = {}
        encoded = None
        if data is not None:
            csrf = self.request("/session/csrf")
            headers[csrf["header"]] = csrf["token"]
            form = path == "/session/login"
            headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
            encoded = (urllib.parse.urlencode(data) if form else json.dumps(data)).encode()
        request = urllib.request.Request(BASE + "/api/v1" + path, encoded, headers)
        try:
            with self.http.open(request, timeout=15) as response:
                assert response.status == expected, (path, response.status, expected)
                body = response.read()
                return json.loads(body) if body else None
        except urllib.error.HTTPError as error:
            assert error.code == expected, (path, error.code, expected, error.read().decode())

def admin():
    client = Client()
    client.request("/session/login", {"username": "admin", "password": PASSWORD}, 204)
    return client

def main():
    guest = Client()
    guest.request("/public/squad")
    guest.request("/finance/players/1", expected=401)
    guest.request("/team/players", {"name": "unauthorized", "role": "Bowler"}, 401)
    client = admin()
    players = [
        client.request("/team/players", {"name": f"Demo Player {i:02}", "role": "All-rounder"})
        for i in range(1, 12)
    ]

    def fixture(name):
        return client.request("/team/fixtures", {
            "opponent": name, "venue": "Demo Ground",
            "startsAt": "2027-01-16T12:30:00+05:30", "costPaise": 850000, "format": "T30 Red Ball"
        })

    def allocate(session, match, expected=200):
        return session.request(f"/finance/fixtures/{match}/allocate", [
            {"playerId": player, "playing": True, "rate": "STANDARD", "fixedPaise": 0}
            for player in players
        ], expected)

    player_password = uuid.uuid4().hex
    client.request("/users", {"username": "demo-player", "password": player_password,
                              "role": "PLAYER", "playerId": players[0]})
    player_session = Client()
    player_session.request("/session/login", {"username": "demo-player", "password": player_password}, 204)
    player_session.request(f"/finance/players/{players[1]}", expected=403)
    player_session.request("/team/players", {"name": "unauthorized", "role": "Bowler"}, 403)
    first, second = fixture("Demo Eleven"), fixture("Demo Strikers")
    recharge = {"playerId": players[0], "amount": 90000, "requestId": str(uuid.uuid4())}
    client.request("/finance/cash", recharge)
    client.request("/finance/cash", recharge)
    client.request("/finance/cash", {**recharge, "amount": 90001}, 400)
    with concurrent.futures.ThreadPoolExecutor(2) as executor:
        futures = [executor.submit(allocate, admin(), match) for match in (first, second)]
        for future in futures:
            assert future.result()["teamSharePaise"] == 0
    allocate(client, first, 400)
    player = f"/finance/players/{players[0]}"
    assert client.request(player)["balance"] == {"wallet": 0, "dues": 64546}
    payment = {"playerId": players[1], "fixtureId": first, "amount": 10000, "requestId": str(uuid.uuid4())}
    client.request("/finance/cash", payment)
    client.request("/finance/cash", payment)
    for _ in range(2):
        client.request(f"/finance/fixtures/{first}/reverse?status=POSTPONED", {})
    assert client.request(f"/finance/players/{players[1]}")["balance"] == {"wallet": 10000, "dues": 77273}
    client.request(f"/finance/fixtures/{second}/reverse?status=CANCELLED", {})
    assert client.request(player)["balance"] == {"wallet": 90000, "dues": 0}
    assert player_session.request("/me/statement")["balance"] == {"wallet": 90000, "dues": 0}
    client.request("/session/logout", {}, 204)
    client.request(player, expected=401)
    print("HTTP smoke passed: role gates, sessions, concurrent allocation, payments, idempotency and reversals.")

if __name__ == "__main__":
    main()
