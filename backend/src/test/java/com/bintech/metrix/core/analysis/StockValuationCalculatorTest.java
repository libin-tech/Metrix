package com.bintech.metrix.core.analysis;

import com.bintech.metrix.core.analysis.StockValuationCalculator.DailyValuation;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StockValuationCalculatorTest {

    private static final LocalDate START_DATE = LocalDate.of(2026, 7, 1);

    @Test
    void shouldConvertAndAverageBothSetsOfHistoricalMultiples() {
        var history = IntStream.rangeClosed(1, 60)
                .mapToObj(day -> row(day, day, 60 + day)).toList();

        var result = StockValuationCalculator.calculate(history);

        assertEquals(history.getLast().date(), result.date());
        assertEquals(BigDecimal.valueOf(60), result.peTtm());
        assertEquals(BigDecimal.valueOf(120), result.pb());
        assertEquals(history.getLast().marketCap(), result.marketCap());
        assertEquals(prices("53.63", "75.75", "97.88"), result.priceCutoffs());
    }

    @Test
    void shouldKeepNegativeLatestPeVisibleAndPriceFromPbAlone() {
        var history = IntStream.rangeClosed(1, 60)
                .mapToObj(day -> row(day, day == 60 ? -10 : day, 60 + day)).toList();

        var result = StockValuationCalculator.calculate(history);

        assertEquals(BigDecimal.valueOf(-10), result.peTtm());
        assertEquals(prices("75.75", "90.50", "105.25"), result.priceCutoffs());
    }

    @Test
    void shouldPreserveLatestMultiplesWhenPriceBandsCannotBeDistinguished() {
        var shortHistory = IntStream.rangeClosed(1, 59).mapToObj(day -> row(day, day, 0)).toList();
        var flatHistory = IntStream.rangeClosed(1, 60).mapToObj(day -> row(day, 10, 0)).toList();
        var shortResult = StockValuationCalculator.calculate(shortHistory);

        assertEquals(BigDecimal.valueOf(59), shortResult.peTtm());
        assertTrue(shortResult.priceCutoffs().isEmpty());
        assertTrue(StockValuationCalculator.calculate(flatHistory).priceCutoffs().isEmpty());
        assertNull(StockValuationCalculator.calculate(List.of()));
    }

    private DailyValuation row(int day, int peTtm, int pb) {
        return new DailyValuation(START_DATE.plusDays(day), BigDecimal.valueOf(120),
                BigDecimal.valueOf(peTtm), BigDecimal.valueOf(pb), BigDecimal.valueOf(day * 100_000_000L));
    }

    private List<BigDecimal> prices(String first, String second, String third) {
        return List.of(new BigDecimal(first), new BigDecimal(second), new BigDecimal(third));
    }
}
