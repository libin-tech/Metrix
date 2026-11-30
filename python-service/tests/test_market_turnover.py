import importlib.util
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location(
    "market_turnover", Path(__file__).parents[1] / "baostock_market_turnover.py"
)
turnover = importlib.util.module_from_spec(spec)
spec.loader.exec_module(turnover)


def queryResult(rows):
    result = Mock(error_code="0")
    result.next.side_effect = [True] * len(rows) + [False]
    result.get_row_data.side_effect = rows
    return result


class MarketTurnoverTest(unittest.TestCase):
    def setUp(self):
        self.endDate = date(2026, 11, 10)
        self.tradingDates = ["2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10"]
        patcher = patch.object(turnover, "bs")
        self.baostock = patcher.start()
        self.addCleanup(patcher.stop)
        self.baostock.login.return_value = Mock(error_code="0")
        self.baostock.query_trade_dates.side_effect = self.mockTradingCalendar

    def mockTradingCalendar(self, start_date, end_date):
        startDate, endDate = date.fromisoformat(start_date), date.fromisoformat(end_date)
        days = [(startDate + timedelta(days=index)).isoformat() for index in range((endDate - startDate).days + 1)]
        return queryResult([(day, "1" if day in self.tradingDates else "0") for day in days])

    def mockDailyTurnover(self, shanghaiDates, shenzhenDates):
        self.baostock.query_history_k_data_plus.side_effect = [
            queryResult([(day, "10", "200") for day in shanghaiDates]),
            queryResult([(day, "20", "300") for day in shenzhenDates]),
        ]

    def testRejectsWindowWithMissingTradingDay(self):
        self.mockDailyTurnover(self.tradingDates, [day for day in self.tradingDates if day != "2026-11-09"])

        with self.assertRaisesRegex(RuntimeError, "2026-11-09"):
            turnover.build_market_turnover(3, self.endDate)

    def testCompletedHistoryCrossesWeekendAndExcludesCurrentSession(self):
        self.mockDailyTurnover(self.tradingDates[:-1], self.tradingDates[:-1])

        data = turnover.build_market_turnover(3, self.endDate, completedOnly=True)

        self.assertEqual([row["date"] for row in data["history"]], self.tradingDates[:-1])
        self.assertEqual(data["amount"], 500)
        self.assertTrue(data["isTradingDay"])
        self.assertEqual(self.baostock.query_history_k_data_plus.call_args.kwargs["end_date"], "2026-11-09")
