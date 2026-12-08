package com.bintech.metrix.dto.response;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** 最新日度估值、总市值（元）及用于划分四档价格区间的 P25、P50、P75 价格。 */
public record MarketWorkbenchValuation(LocalDate date, BigDecimal peTtm, BigDecimal pb, BigDecimal marketCap,
                                      List<BigDecimal> priceCutoffs) {
}
