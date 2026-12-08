package com.bintech.metrix.service.impl;

import cn.hutool.json.JSONObject;
import cn.hutool.json.JSONUtil;
import com.bintech.metrix.config.MarketTurnoverProperties;
import com.bintech.metrix.constants.ApiConstants;
import com.bintech.metrix.constants.CacheConstants;
import com.bintech.metrix.constants.SystemConstants;
import com.bintech.metrix.core.analysis.MarketReviewDataFetcher;
import com.bintech.metrix.service.MarketDataService;
import com.bintech.metrix.service.RedisCacheService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MarketIndexServiceImplTest {

    @TempDir
    Path tempDir;

    @Test
    void shouldServeAvailableIndexHistoryAndCacheItSeparatelyFromQuotes() throws IOException {
        Map<String, String> cache = new HashMap<>();
        MarketTurnoverProperties properties = new MarketTurnoverProperties();
        MarketReviewDataFetcher fetcher = new MarketReviewDataFetcher(properties);
        ReflectionTestUtils.setField(fetcher, "pythonExecutable", "/bin/sh");
        ReflectionTestUtils.setField(fetcher, "akshareScriptPath", tempDir.resolve("akshare.py").toString());
        String payload = """
                {"status":"success","data":{"sh000001":{"records":[{"date":"2026-12-08","close":3900}]},"sh000300":{"error":"unavailable"}}}
                """;
        Path script = Files.writeString(tempDir.resolve("akshare_index.py"), "printf '%s\\n' '" + payload + "'\n");
        MarketIndexServiceImpl service = new MarketIndexServiceImpl(createRedisCacheService(cache), properties, null, fetcher);

        Map<String, Object> history = service.getIndexHistory();
        assertEquals(List.of("sh000001"), history.keySet().stream().toList());
        assertEquals(3900, JSONUtil.parseObj(history).getJSONArray("sh000001").getJSONObject(0).getInt("close"));
        Files.delete(script);
        assertEquals(history, service.getIndexHistory());
        assertFalse(cache.containsKey(CacheConstants.MARKET_DASHBOARD_INDEX_LAST_SUCCESS_KEY));
    }

    @Test
    @DisplayName("当天成交额与缓存相同时，刷新仍应补上历史缺失的交易日")
    void shouldBackfillMissingTradingDayFromFreshLegacyCache() throws IOException {
        Long userId = 1L;
        LocalDate today = LocalDate.now(ZoneId.of(SystemConstants.MARKET_TIME_ZONE_ID));
        List<Map<String, Object>> history = createHistory(today);
        Object missingTradingDay = history.get(history.size() - 2).get("date");
        Map<String, Object> live = createTurnover(today.toString(), 200L);
        List<Map<String, Object>> gappedHistory = Stream.concat(
                history.stream().skip(1).filter(item -> !item.get("date").equals(missingTradingDay)),
                Stream.of(Map.<String, Object>of("date", today.toString(), "amount", 200L))).toList();
        Map<String, String> cache = new HashMap<>();
        String cacheKey = CacheConstants.MARKET_TURNOVER_LAST_SUCCESS_KEY_PREFIX + userId;
        cache.put(cacheKey, JSONUtil.toJsonStr(wrapTurnover(Map.of("history", gappedHistory, "amount", 200L))));
        cache.put(CacheConstants.MARKET_TURNOVER_REFRESH_AT_KEY_PREFIX + userId,
                String.valueOf(System.currentTimeMillis()));
        MarketIndexServiceImpl service = createService(cache, new AtomicBoolean(), new AtomicReference<>(live), history, true);

        JSONObject data = JSONUtil.parseObj(service.getMarketTurnover(userId)).getJSONObject(ApiConstants.KEY_DATA);

        assertEquals(SystemConstants.MARKET_TURNOVER_HISTORY_SIZE, data.getJSONArray("history").size());
        assertEquals(missingTradingDay, data.getJSONArray("history").getJSONObject(history.size() - 3).getStr("date"));
        assertEquals(200L, data.getLong("amount"));
        assertEquals(100L, data.getLong("difference"));
        assertEquals(data.toString(), JSONUtil.parseObj(cache.get(cacheKey)).getJSONObject(ApiConstants.KEY_DATA).toString());
    }

    @Test
    @DisplayName("跨交易日时不能因刷新时间较新而直接返回昨日成交额缓存")
    void shouldRefreshTurnoverWhenCachedDataIsFromPreviousDay() throws IOException {
        Long userId = 1L;
        LocalDate today = LocalDate.now(ZoneId.of(SystemConstants.MARKET_TIME_ZONE_ID));
        Map<String, String> cache = new HashMap<>();
        AtomicBoolean marketDataRequested = new AtomicBoolean();
        AtomicReference<Map<String, Object>> live = new AtomicReference<>(createTurnover(today.toString(), 200L));
        MarketIndexServiceImpl service = createService(cache, marketDataRequested, live, createHistory(today), true);

        cache.put(CacheConstants.MARKET_TURNOVER_LAST_SUCCESS_KEY_PREFIX + userId,
                JSONUtil.toJsonStr(verifiedTurnover(today.minusDays(1), createHistory(today.minusDays(1)))));
        cache.put(CacheConstants.MARKET_TURNOVER_REFRESH_AT_KEY_PREFIX + userId,
                String.valueOf(System.currentTimeMillis()));

        Map<String, Object> turnover = service.getMarketTurnover(userId);

        JSONObject data = JSONUtil.parseObj(turnover).getJSONObject(ApiConstants.KEY_DATA);
        assertEquals(200L, data.getLong("amount"));
        assertTrue(marketDataRequested.get());
    }

    @Test
    @DisplayName("实时行情为上一交易日或缺少成交额时，刷新仍发布完整的已收盘历史")
    void shouldPublishHistoryWhenLiveTurnoverIsStaleOrInvalid() throws IOException {
        LocalDate today = LocalDate.now(ZoneId.of(SystemConstants.MARKET_TIME_ZONE_ID));
        List<Map<String, Object>> history = createHistory(today);
        String lastClosedDate = (String) history.getLast().get("date");
        AtomicReference<Map<String, Object>> live = new AtomicReference<>(createTurnover(lastClosedDate, 999L));
        MarketIndexServiceImpl service = createService(new HashMap<>(), new AtomicBoolean(), live, history, true);

        for (Long userId : List.of(1L, 2L)) {
            JSONObject data = JSONUtil.parseObj(service.getMarketTurnover(userId)).getJSONObject(ApiConstants.KEY_DATA);
            assertEquals(history.size(), data.getJSONArray("history").size());
            assertEquals(lastClosedDate, data.getJSONArray("history").getJSONObject(history.size() - 1).getStr("date"));
            assertEquals(100L, data.getLong("amount"));
            live.set(createInvalidTurnover(today.toString()));
        }
    }

    @Test
    @DisplayName("盘中刷新只更新当天一条记录，并复用当天通过校验的历史")
    void shouldUpdateCachedTurnoverWhenLatestTurnoverIsToday() throws IOException {
        LocalDate today = LocalDate.now(ZoneId.of(SystemConstants.MARKET_TIME_ZONE_ID));
        Map<String, String> cache = new HashMap<>();
        AtomicReference<Map<String, Object>> live = new AtomicReference<>(createTurnover(today.toString(), 200L));
        List<Map<String, Object>> history = createHistory(today);
        MarketIndexServiceImpl service = createService(cache, new AtomicBoolean(), live, history, true);
        service.getMarketTurnover(1L);
        Files.delete(tempDir.resolve("turnover.sh"));
        live.set(createTurnover(today.toString(), 250L));
        cache.put(CacheConstants.MARKET_TURNOVER_REFRESH_AT_KEY_PREFIX + 1L, "0");

        JSONObject data = JSONUtil.parseObj(service.getMarketTurnover(1L)).getJSONObject(ApiConstants.KEY_DATA);

        assertEquals(250L, data.getLong("amount"));
        assertEquals(150L, data.getLong("difference"));
        assertEquals(history.size(), data.getJSONArray("history").size());
        assertEquals(today.toString(), data.getJSONArray("history").getJSONObject(history.size() - 1).getStr("date"));
    }

    @Test
    @DisplayName("休市日保留最近已收盘的 60 个交易日")
    void shouldKeepClosedHistoryOnNonTradingDay() throws IOException {
        LocalDate today = LocalDate.now(ZoneId.of(SystemConstants.MARKET_TIME_ZONE_ID));
        List<Map<String, Object>> history = createHistory(today);
        AtomicBoolean marketDataRequested = new AtomicBoolean();
        AtomicReference<Map<String, Object>> live = new AtomicReference<>(createTurnover(today.toString(), 200L));
        MarketIndexServiceImpl service = createService(new HashMap<>(), marketDataRequested, live, history, false);

        JSONObject data = JSONUtil.parseObj(service.getMarketTurnover(1L)).getJSONObject(ApiConstants.KEY_DATA);

        assertEquals(history.getLast().get("date"), data.getJSONArray("history").getJSONObject(history.size() - 1).getStr("date"));
        assertEquals(100L, data.getLong("amount"));
        assertFalse(marketDataRequested.get());
    }

    @Test
    @DisplayName("历史源暂时缺档时保留上次校验结果，下次刷新继续补齐")
    void shouldRetryWhenHistoricalRefreshFails() throws IOException {
        Long userId = 1L;
        LocalDate today = LocalDate.now(ZoneId.of(SystemConstants.MARKET_TIME_ZONE_ID));
        LocalDate previousDay = today.minusDays(1);
        Map<String, String> cache = new HashMap<>();
        String cacheKey = CacheConstants.MARKET_TURNOVER_LAST_SUCCESS_KEY_PREFIX + userId;
        JSONObject previous = verifiedTurnover(previousDay, createHistory(previousDay));
        cache.put(cacheKey, previous.toString());
        MarketIndexServiceImpl service = createService(cache, new AtomicBoolean(), new AtomicReference<>(),
                createHistory(today), false);
        Path script = tempDir.resolve("turnover.sh");
        String successfulScript = Files.readString(script);
        Files.writeString(script, "printf '%s\\n' '{\"status\":\"error\",\"message\":\"missing trading day\"}'\n");

        assertEquals(previous.toString(), service.getMarketTurnover(userId).toString());
        assertEquals(previous.toString(), cache.get(cacheKey));

        Files.writeString(script, successfulScript);
        service.getMarketTurnover(userId);

        assertEquals(today.toString(), JSONUtil.parseObj(cache.get(cacheKey)).getStr("historyCheckedOn"));
    }

    private List<Map<String, Object>> createHistory(LocalDate endExclusive) {
        return Stream.iterate(endExclusive.minusDays(1), date -> date.minusDays(1))
                .filter(date -> date.getDayOfWeek().compareTo(DayOfWeek.FRIDAY) <= 0)
                .limit(SystemConstants.MARKET_TURNOVER_HISTORY_SIZE)
                .sorted()
                .map(date -> Map.<String, Object>of("date", date.toString(), "amount", 100L))
                .toList();
    }

    private JSONObject verifiedTurnover(LocalDate checkedOn, List<Map<String, Object>> history) {
        return JSONUtil.parseObj(wrapTurnover(Map.of("history", history, "amount", 100L, "isTradingDay", true)))
                .set("historyCheckedOn", checkedOn.toString());
    }

    private Map<String, Object> createTurnover(String date, long amount) {
        Map<String, Object> item = new HashMap<>();
        item.put("date", date);
        item.put("amount", amount);

        Map<String, Object> data = new HashMap<>();
        data.put("amount", amount);
        data.put("difference", 0L);
        data.put("history", List.of(item));

        return wrapTurnover(data);
    }

    private Map<String, Object> createInvalidTurnover(String date) {
        Map<String, Object> item = new HashMap<>();
        item.put("date", date);

        Map<String, Object> data = new HashMap<>();
        data.put("history", List.of(item));

        return wrapTurnover(data);
    }

    private Map<String, Object> wrapTurnover(Map<String, Object> data) {
        return Map.of(ApiConstants.KEY_STATUS, ApiConstants.STATUS_SUCCESS, ApiConstants.KEY_DATA, data);
    }

    private MarketIndexServiceImpl createService(Map<String, String> cache,
                                                 AtomicBoolean marketDataRequested,
                                                 AtomicReference<Map<String, Object>> live,
                                                 List<Map<String, Object>> history,
                                                 boolean tradingDay) throws IOException {
        Map<String, Object> historical = wrapTurnover(Map.of(
                "history", history, "amount", 100L, "difference", 0L, "isTradingDay", tradingDay));
        String json = JSONUtil.toJsonStr(historical);
        Path script = Files.writeString(tempDir.resolve("turnover.sh"), "printf '%s\\n' '" + json + "'\n");
        MarketTurnoverProperties properties = new MarketTurnoverProperties();
        properties.setBaostockMarketTurnoverScriptPath(script.toString());
        MarketIndexServiceImpl service = new MarketIndexServiceImpl(createRedisCacheService(cache),
                properties, createMarketDataService(marketDataRequested, live), new MarketReviewDataFetcher(properties));
        ReflectionTestUtils.setField(service, "pythonExecutable", "/bin/sh");
        return service;
    }

    private RedisCacheService createRedisCacheService(Map<String, String> cache) {
        return RedisCacheService.class.cast(Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class[]{RedisCacheService.class}, (proxy, method, arguments) -> {
                    if ("get".equals(method.getName())) {
                        return cache.get(arguments[0]);
                    }
                    if ("setJson".equals(method.getName())) cache.put((String) arguments[0], JSONUtil.toJsonStr(arguments[1]));
                    if ("set".equals(method.getName())) cache.put((String) arguments[0], (String) arguments[1]);
                    return null;
                }));
    }

    private MarketDataService createMarketDataService(AtomicBoolean marketDataRequested,
                                                       AtomicReference<Map<String, Object>> latestTurnover) {
        return MarketDataService.class.cast(Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class[]{MarketDataService.class}, (proxy, method, arguments) -> {
                    if ("fetchMarketTurnoverData".equals(method.getName())) {
                        marketDataRequested.set(true);
                        return latestTurnover.get();
                    }
                    return null;
                }));
    }

}
