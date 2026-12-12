import httpx


async def test_behbahan_air_proxy_caches_upstream(client, fake_redis, monkeypatch):
    calls = {"login": 0, "aqi": 0}

    class FakeResponse:
        status_code = 200

        def __init__(self, payload):
            self.payload = payload

        def json(self):
            return self.payload

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, data=None):
            calls["login"] += 1
            assert url.endswith("/webapp_login/")
            assert data == {"grant_type": "password"}
            return FakeResponse({"access_token": "token"})

        async def get(self, url, params=None, headers=None):
            calls["aqi"] += 1
            assert params == {"StateId": 9}
            assert headers == {"Authorization": "Bearer token"}
            return FakeResponse(
                [
                    {"stationId": 21, "aqi": 10.0, "pM2_5": 10.0, "date": "x"},
                    {"stationId": 44, "aqi": 68.0, "pM2_5": 68.0, "date": "2026-12-12T14:00:00"},
                ]
            )

    monkeypatch.setattr("app.services.air_quality.httpx.AsyncClient", FakeClient)

    first = await client.get("/api/v1/air-quality/behbahan")
    assert first.status_code == 200
    assert first.json()["data"] == {
        "aqi": 68.0,
        "pm25": 68.0,
        "date": "2026-12-12T14:00:00",
    }

    second = await client.get("/api/v1/air-quality/behbahan")
    assert second.json() == first.json()
    assert calls == {"login": 1, "aqi": 1}


async def test_behbahan_air_proxy_reports_upstream_failure(client, monkeypatch):
    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            raise httpx.ConnectError("down")

        async def __aexit__(self, *args):
            return False

    monkeypatch.setattr("app.services.air_quality.httpx.AsyncClient", FakeClient)

    response = await client.get("/api/v1/air-quality/behbahan")
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "air_quality_unavailable"
