package com.bintech.metrix.service.impl;

import cn.hutool.json.JSONArray;
import cn.hutool.json.JSONObject;
import cn.hutool.json.JSONUtil;
import com.bintech.metrix.config.MarketTurnoverProperties;
import com.bintech.metrix.constants.ApiConstants;
import com.bintech.metrix.constants.CacheConstants;
import com.bintech.metrix.constants.SystemConstants;
import com.bintech.metrix.core.analysis.MarketReviewDataFetcher;
import com.bintech.metrix.service.MarketDataService;
import com.bintech.metrix.service.MarketIndexService;
import com.bintech.metrix.service.RedisCacheService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@Slf4j
@Service
@RequiredArgsConstructor
public class MarketIndexServiceImpl implements MarketIndexService {

    private static final String HISTORY_CHECKED_ON_KEY = "historyCheckedOn";
    private static final String TRADING_DAY_KEY = "isTradingDay";

    @Value("${python.executable:python}")
    private String pythonExecutable;

    @Value("${python.akshare-script-path:python-service/akshare.py}")
    private String akshareScriptPath;

    private final RedisCacheService redisCacheService;
    private final MarketTurnoverProperties marketTurnoverProperties;
    private final MarketDataService marketDataService;
    private final MarketReviewDataFetcher marketReviewDataFetcher;
    private final Object indexHistoryLock = new Object();

    @Override
    public Map<String, Object> getMarketIndex() {
        String scriptPath = akshareScriptPath.replace("akshare.py", "akshare_index_spot.py");

        List<String> command = new ArrayList<>();
        command.add(pythonExecutable);
        command.add(scriptPath);
        command.add("--symbols");
        command.add("sh000001,sz399001,sz399006,sh000688");

        log.info("执行大盘指数实时行情脚本: {}", String.join(" ", command));

        return runScript(command, "MarketIndex", SystemConstants.DEFAULT_TIMEOUT_SECONDS);
    }

    /** 首页指数日 K 为公共行情，短时复用缓存并合并并发加载。 */
    @Override
    public Map<String, Object> getIndexHistory() {
        synchronized (indexHistoryLock) {
            String cacheKey = CacheConstants.MARKET_DASHBOARD_INDEX_HISTORY_KEY;
            try {
                String cached = redisCacheService.get(cacheKey);
                if (cached != null && !cached.isBlank()) {
                    return JSONUtil.parseObj(cached);
                }
            } catch (RuntimeException error) {
                log.warn("读取首页指数日 K 缓存失败: {}", error.getMessage());
            }
            JSONObject history = marketReviewDataFetcher.fetchIndexHistory(
                    SystemConstants.HOME_INDEX_SYMBOLS, SystemConstants.HOME_INDEX_HISTORY_COUNT);
            if (!history.isEmpty()) {
                try {
                    redisCacheService.setJson(cacheKey, history,
                            Duration.ofMinutes(CacheConstants.MARKET_INDEX_HISTORY_TTL_MINUTES));
                } catch (RuntimeException error) {
                    log.warn("保存首页指数日 K 缓存失败: {}", error.getMessage());
                }
            }
            return history;
        }
    }

    /**
     * 获取沪深两市合计成交额，并返回最近 60 个交易日趋势。
     *
     * @return 市场成交额数据
     */
    @Override
    public synchronized Map<String, Object> getMarketTurnover(Long userId) {
        String today = LocalDate.now(ZoneId.of(SystemConstants.MARKET_TIME_ZONE_ID)).toString();
        JSONObject cachedTurnover = getCachedMarketTurnover(userId);
        boolean historyCheckedToday = cachedTurnover != null && today.equals(cachedTurnover.getStr(HISTORY_CHECKED_ON_KEY));
        if (historyCheckedToday && isMarketTurnoverFresh(userId)) {
            return cachedTurnover;
        }

        JSONObject turnover;
        try {
            turnover = historyCheckedToday ? cachedTurnover : fetchHistoricalMarketTurnover(today);
        } catch (RuntimeException e) {
            log.warn("校验市场成交额历史失败，返回最近通过校验的结果: {}", e.getMessage());
            return cachedTurnover == null ? createEmptyMarketTurnover() : cachedTurnover;
        }

        if (Boolean.TRUE.equals(turnover.getJSONObject(ApiConstants.KEY_DATA).getBool(TRADING_DAY_KEY))) {
            refreshCurrentTurnover(userId, turnover, today);
        }
        cacheMarketTurnover(userId, turnover);
        return turnover;
    }

    private boolean isMarketTurnoverFresh(Long userId) {
        String refreshAt = redisCacheService.get(getMarketTurnoverRefreshAtKey(userId));
        if (refreshAt == null || refreshAt.isBlank()) {
            return false;
        }
        try {
            return System.currentTimeMillis() - Long.parseLong(refreshAt)
                    < SystemConstants.MARKET_TURNOVER_REFRESH_INTERVAL_MILLIS;
        } catch (NumberFormatException e) {
            log.warn("市场成交额缓存刷新时间无效: {}", refreshAt);
            return false;
        }
    }

    /**
     * 每天首次刷新时重建已收盘的 60 日窗口，成功后记录校验日期。
     */
    private JSONObject fetchHistoricalMarketTurnover(String today) {
        List<String> command = List.of(pythonExecutable, marketTurnoverProperties.getBaostockMarketTurnoverScriptPath(),
                "--count", String.valueOf(SystemConstants.MARKET_TURNOVER_HISTORY_SIZE),
                "--end-date", today, "--completed-only");
        JSONObject turnover = runScript(command, "BaostockMarketTurnover", marketTurnoverProperties.getTimeoutSeconds());
        if (!hasCompleteHistory(turnover)) {
            throw new IllegalStateException("市场成交额历史校验结果无效");
        }
        turnover.set(HISTORY_CHECKED_ON_KEY, today);
        return turnover;
    }

    /** 同花顺只更新当天点位，上游暂不可用时仍能提供已校验的历史。 */
    private void refreshCurrentTurnover(Long userId, JSONObject turnover, String today) {
        try {
            Map<String, Object> response = marketDataService.fetchMarketTurnoverData(userId);
            JSONObject latest = getLatestTurnoverItem(response == null ? null : JSONUtil.parseObj(response));
            if (latest != null && today.equals(latest.getStr("date"))) {
                mergeLatestTurnover(turnover.getJSONObject(ApiConstants.KEY_DATA), latest);
            }
        } catch (RuntimeException e) {
            log.warn("刷新当日市场成交额失败: {}", e.getMessage());
        }
    }

    private static void mergeLatestTurnover(JSONObject data, JSONObject latest) {
        JSONArray history = data.getJSONArray("history");
        int lastIndex = history.size() - 1;
        if (latest.getStr("date").equals(history.getJSONObject(lastIndex).getStr("date"))) {
            history.set(lastIndex, latest);
        } else {
            history.add(latest);
            history.remove(0);
        }
        long amount = latest.getLong("amount");
        data.set("amount", amount);
        data.set("difference", amount - history.getJSONObject(history.size() - 2).getLong("amount"));
    }

    private static boolean hasCompleteHistory(JSONObject result) {
        JSONObject data = result.getJSONObject(ApiConstants.KEY_DATA);
        return getLatestTurnoverItem(result) != null
                && data.getJSONArray("history").size() == SystemConstants.MARKET_TURNOVER_HISTORY_SIZE
                && data.getBool(TRADING_DAY_KEY) != null;
    }

    private static JSONObject getLatestTurnoverItem(JSONObject result) {
        if (result == null || !ApiConstants.STATUS_SUCCESS.equals(result.getStr(ApiConstants.KEY_STATUS))) {
            return null;
        }
        JSONObject data = result.getJSONObject(ApiConstants.KEY_DATA);
        JSONArray history = data == null ? null : data.getJSONArray("history");
        if (history == null || history.isEmpty()) {
            return null;
        }

        JSONObject latestItem = history.getJSONObject(history.size() - 1);
        if (latestItem == null) {
            return null;
        }
        String latestDate = latestItem.getStr("date");
        Long latestAmount = latestItem.getLong("amount");
        return latestDate != null && !latestDate.isBlank() && latestAmount != null && latestAmount >= 0 ? latestItem : null;
    }

    @Override
    public JSONObject getCachedMarketTurnover(Long userId) {
        String cacheValue = redisCacheService.get(getMarketTurnoverLastSuccessKey(userId));
        if (cacheValue == null || cacheValue.isBlank()) {
            return null;
        }
        try {
            JSONObject cachedTurnover = JSONUtil.parseObj(cacheValue);
            return cachedTurnover.getStr(HISTORY_CHECKED_ON_KEY) != null && hasCompleteHistory(cachedTurnover)
                    ? cachedTurnover : null;
        } catch (RuntimeException e) {
            log.warn("市场成交额缓存无效: {}", e.getMessage());
            return null;
        }
    }

    private void cacheMarketTurnover(Long userId, Map<String, Object> marketTurnover) {
        try {
            redisCacheService.setJson(getMarketTurnoverLastSuccessKey(userId), marketTurnover);
            redisCacheService.set(getMarketTurnoverRefreshAtKey(userId), String.valueOf(System.currentTimeMillis()));
        } catch (RuntimeException e) {
            log.warn("缓存市场成交额失败: {}", e.getMessage());
        }
    }

    private String getMarketTurnoverLastSuccessKey(Long userId) {
        return CacheConstants.MARKET_TURNOVER_LAST_SUCCESS_KEY_PREFIX + userId;
    }

    private String getMarketTurnoverRefreshAtKey(Long userId) {
        return CacheConstants.MARKET_TURNOVER_REFRESH_AT_KEY_PREFIX + userId;
    }

    private Map<String, Object> createEmptyMarketTurnover() {
        Map<String, Object> data = new HashMap<>();
        data.put("history", Collections.emptyList());

        Map<String, Object> result = new HashMap<>();
        result.put(ApiConstants.KEY_STATUS, ApiConstants.STATUS_SUCCESS);
        result.put(ApiConstants.KEY_DATA, data);
        return result;
    }

    private JSONObject runScript(List<String> command, String sourceName, int timeoutSeconds) {
        String timeoutMsg = sourceName + "脚本执行超时（" + timeoutSeconds + "秒）";

        try {
            ProcessBuilder pb = new ProcessBuilder(command);
            pb.redirectErrorStream(true);
            pb.environment().put("PYTHONIOENCODING", "utf-8");

            Process process = pb.start();

            StringBuilder outputBuilder = new StringBuilder();
            Thread reader = Thread.ofVirtual()
                    .name("market-index-reader")
                    .start(() -> {
                        try (BufferedReader br = new BufferedReader(
                                new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                            String line;
                            while ((line = br.readLine()) != null) {
                                outputBuilder.append(line).append('\n');
                            }
                        } catch (IOException e) {
                            log.warn("读取{}脚本输出流异常: {}", sourceName, e.getMessage());
                        }
                    });

            boolean finished = process.waitFor(timeoutSeconds, TimeUnit.SECONDS);
            reader.join(SystemConstants.READER_JOIN_TIMEOUT_MILLIS);

            if (!finished) {
                process.destroyForcibly();
                log.error("{}", timeoutMsg);
                throw new RuntimeException(timeoutMsg);
            }

            String output = outputBuilder.toString().trim();
            if (output.isEmpty()) {
                log.error("{}脚本输出为空", sourceName);
                throw new RuntimeException(sourceName + "数据获取失败: 脚本输出为空");
            }
            log.info("{}脚本输出: {}", sourceName, output);

            JSONObject json = JSONUtil.parseObj(output);

            if (!ApiConstants.STATUS_SUCCESS.equals(json.getStr(ApiConstants.KEY_STATUS))) {
                String msg = json.getStr(ApiConstants.KEY_MESSAGE, sourceName + "脚本执行失败");
                log.error("{}脚本返回错误: {}", sourceName, msg);
                throw new RuntimeException(sourceName + "数据获取失败: " + msg);
            }

            log.debug("{}脚本返回结果: {}", sourceName, json);
            return json;

        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            log.error("执行{}脚本异常: {}", sourceName, e.getMessage(), e);
            throw new RuntimeException(sourceName + "数据获取异常: " + e.getMessage());
        }
    }
}
