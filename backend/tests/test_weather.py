import httpx


async def test_behbahan_weather_proxy_caches_upstream(client, fake_redis, monkeypatch):
    calls = {"forecast": 0}

    class FakeResponse:
        status_code = 200

        def json(self):
            return {
                "current": {
                    "temperature_2m": 31.5,
                    "relative_humidity_2m": 40,
                    "wind_speed_10m": 12.0,
                    "weather_code": 1,
                },
                "daily": {
                    "temperature_2m_max": [38.0],
                    "temperature_2m_min": [24.0],
                },
            }

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None):
            calls["forecast"] += 1
            assert url == "https://api.open-meteo.com/v1/forecast"
            assert params["latitude"] == 30.5959
            assert params["longitude"] == 50.2417
            return FakeResponse()

    monkeypatch.setattr("app.services.weather.httpx.AsyncClient", FakeClient)

    first = await client.get("/api/v1/weather/behbahan")
    assert first.status_code == 200
    assert first.json()["data"] == {
        "temperature": 31.5,
        "humidity": 40.0,
        "wind": 12.0,
        "code": 1,
        "max": 38.0,
        "min": 24.0,
    }

    second = await client.get("/api/v1/weather/behbahan")
    assert second.json() == first.json()
    assert calls["forecast"] == 1
    assert fake_redis.ttls["weather:behbahan"] == 15 * 60


async def test_behbahan_weather_proxy_reports_upstream_failure(client, monkeypatch):
    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            raise httpx.ConnectError("down")

        async def __aexit__(self, *args):
            return False

    monkeypatch.setattr("app.services.weather.httpx.AsyncClient", FakeClient)

    response = await client.get("/api/v1/weather/behbahan")
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "weather_unavailable"
