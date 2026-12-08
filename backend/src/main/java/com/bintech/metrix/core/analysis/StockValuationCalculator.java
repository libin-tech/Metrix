package com.bintech.metrix.core.analysis;

import com.bintech.metrix.dto.response.MarketWorkbenchValuation;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.function.Function;
import java.util.stream.IntStream;
import java.util.stream.Stream;

public final class StockValuationCalculator {

    private static final int MINIMUM_SAMPLES = 60;
    private static final MathContext PRECISION = MathContext.DECIMAL128;
    private static final List<BigDecimal> QUANTILES = List.of(
            new BigDecimal("0.25"), new BigDecimal("0.50"), new BigDecimal("0.75"));

    private StockValuationCalculator() {
    }

    /** 用最近日同源收盘价和估值反推每股基准，再按历史正倍数的分位换算价格。 */
    public static MarketWorkbenchValuation calculate(List<DailyValuation> history) {
        if (history.isEmpty()) {
            return null;
        }
        DailyValuation latest = history.getLast();
        List<BigDecimal> cutoffs = calculateCutoffs(history, latest);
        return new MarketWorkbenchValuation(latest.date(), latest.peTtm(), latest.pb(), latest.marketCap(), cutoffs);
    }

    private static List<BigDecimal> calculateCutoffs(List<DailyValuation> history, DailyValuation latest) {
        if (!positive(latest.close())) {
            return List.of();
        }
        List<List<BigDecimal>> estimates = Stream.<Function<DailyValuation, BigDecimal>>of(
                        DailyValuation::peTtm, DailyValuation::pb)
                .map(metric -> estimatePrices(history, latest, metric))
                .filter(prices -> !prices.isEmpty()).toList();
        if (estimates.isEmpty()) {
            return List.of();
        }
        List<BigDecimal> cutoffs = IntStream.range(0, QUANTILES.size())
                .mapToObj(index -> estimates.stream().map(prices -> prices.get(index))
                        .reduce(BigDecimal.ZERO, BigDecimal::add)
                        .divide(BigDecimal.valueOf(estimates.size()), 2, RoundingMode.HALF_UP))
                .toList();
        return positive(cutoffs.getFirst()) && cutoffs.stream().distinct().count() == QUANTILES.size()
                ? cutoffs : List.of();
    }

    private static List<BigDecimal> estimatePrices(List<DailyValuation> history, DailyValuation latest,
                                                   Function<DailyValuation, BigDecimal> metric) {
        BigDecimal latestMultiple = metric.apply(latest);
        if (!positive(latestMultiple)) {
            return List.of();
        }
        List<BigDecimal> multiples = history.stream().map(metric)
                .filter(StockValuationCalculator::positive).sorted().toList();
        if (multiples.size() < MINIMUM_SAMPLES) {
            return List.of();
        }
        return QUANTILES.stream()
                .map(quantile -> percentile(multiples, quantile)
                        .multiply(latest.close()).divide(latestMultiple, PRECISION))
                .toList();
    }

    private static BigDecimal percentile(List<BigDecimal> sorted, BigDecimal quantile) {
        BigDecimal position = quantile.multiply(BigDecimal.valueOf(sorted.size() - 1L));
        int index = position.intValue();
        BigDecimal lower = sorted.get(index);
        BigDecimal upper = sorted.get(index + 1);
        return lower.add(upper.subtract(lower).multiply(position.subtract(BigDecimal.valueOf(index))));
    }

    private static boolean positive(BigDecimal value) {
        return value != null && value.signum() > 0;
    }

    public record DailyValuation(LocalDate date, BigDecimal close, BigDecimal peTtm, BigDecimal pb,
                                 BigDecimal marketCap) {
    }
}
