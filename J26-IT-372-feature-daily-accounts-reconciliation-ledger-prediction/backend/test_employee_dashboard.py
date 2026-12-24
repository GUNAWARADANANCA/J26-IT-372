import unittest
from datetime import datetime
from unittest.mock import patch

from fastapi import HTTPException

from employee_dashboard import get_employee_dashboard


class _Cursor:
    def __init__(self, docs):
        self.docs = list(docs)

    def sort(self, key, direction):
        self.docs.sort(key=lambda doc: str(doc.get(key) or ""), reverse=direction < 0)
        return self

    def limit(self, count):
        self.docs = self.docs[:count]
        return self

    def __iter__(self):
        return iter(self.docs)


class _Collection:
    def __init__(self, docs):
        self.docs = list(docs)

    def find_one(self, query):
        for doc in self.docs:
            if all(doc.get(key) == value for key, value in query.items()):
                return doc
        return None

    def find(self, query=None):
        query = query or {}
        rows = self.docs
        for key, value in query.items():
            if key == "date" and isinstance(value, dict):
                rows = [
                    doc for doc in rows
                    if value.get("$gte", "") <= str(doc.get("date") or "") <= value.get("$lte", "9999")
                ]
            else:
                rows = [doc for doc in rows if doc.get(key) == value]
        return _Cursor(rows)


class _Database(dict):
    pass


class EmployeeDashboardTests(unittest.TestCase):
    def setUp(self):
        self.database = _Database(
            employee=_Collection([{
                "_id": "EMP7",
                "employee_id": "EMP7",
                "employee_name": "Test Officer",
                "designation": "Postman",
                "post_office": "Kandy",
                "department": "Delivery",
                "employment_status": "Active",
                "promotion_eligible": "No",
                "annual_leave_allowance_days": 21,
            }]),
            attendance_log=_Collection([
                {
                    "_id": "att-today",
                    "employee_id": "EMP7",
                    "date": "2026-12-24",
                    "attendance_status": "Late",
                    "check_in_time": "08:55",
                    "working_duration": "—",
                },
                {
                    "_id": "att-yesterday",
                    "employee_id": "EMP7",
                    "date": "2026-12-23",
                    "attendance_status": "On time",
                },
            ]),
            entitlement_leave=_Collection([
                {
                    "_id": "leave-approved",
                    "employee_id": "EMP7",
                    "leave_type": "Annual Leave",
                    "from_date": "2026-12-01",
                    "to_date": "2026-12-02",
                    "days": 2,
                    "status": "Approved",
                },
                {
                    "_id": "leave-pending",
                    "employee_id": "EMP7",
                    "leave_type": "Annual Leave",
                    "from_date": "2026-12-29",
                    "to_date": "2026-12-29",
                    "status": "Pending",
                },
            ]),
            daily_kpi_log=_Collection([{
                "_id": "EMP7-2026-12-24",
                "employee_id": "EMP7",
                "date": "2026-12-24",
                "task_items": [{
                    "id": "route-a",
                    "title": "Deliver registered mail",
                    "task_type": "Delivery",
                    "due_time": "10:00",
                    "priority": "High",
                    "completed": False,
                }],
            }]),
        )
        self.kpi_results = []

        def dashboard(**kwargs):
            self.kpi_results.append(kwargs)
            score = 84 if kwargs["start_date"].startswith("2026-12") else 79
            return {
                "employee_rows": [{
                    "employee_id": "EMP7",
                    "kpi_score": score,
                    "performance_status": "On Track" if score >= 80 else "Needs Improvement",
                    "assigned_tasks": 4,
                    "completed_tasks": 3,
                    "pending_tasks": 1,
                    "completion_rate": 75,
                    "accuracy_rate": 90,
                    "timeliness_rate": 80,
                    "days_logged": 2,
                }],
                "summary": {"attendance_rate": 80},
                "formula": {"name": "Existing KPI formula"},
            }

        self.patches = [
            patch("employee_dashboard.get_db", return_value=self.database),
            patch("employee_dashboard.get_dashboard_data", side_effect=dashboard),
            patch("employee_dashboard.colombo_now", return_value=datetime(2026, 12, 24, 12, 0)),
        ]
        for item in self.patches:
            item.start()

    def tearDown(self):
        for item in self.patches:
            item.stop()

    def test_dashboard_uses_only_linked_employee_data(self):
        result = get_employee_dashboard("EMP7", year=2026, month=12)

        self.assertEqual(result["employee"]["employee_name"], "Test Officer")
        self.assertEqual(result["performance"]["current"]["kpi_score"], 84)
        self.assertEqual(result["performance"]["previous_month"], 79)
        self.assertEqual(result["performance"]["change"], 5)
        self.assertEqual(result["attendance"]["monthly_percentage"], 80)
        self.assertEqual(result["attendance"]["late_arrivals"], 1)
        self.assertEqual(result["leave"]["used_days"], 2)
        self.assertEqual(result["leave"]["remaining_days"], 19)
        self.assertEqual(result["leave"]["pending_count"], 1)
        self.assertTrue(result["tasks"][0]["overdue"])
        self.assertEqual(result["calendar"]["attendance_dates"], ["2026-12-23", "2026-12-24"])
        self.assertEqual(result["reviews"], [])
        self.assertFalse(result["delivery_workflow_available"])
        self.assertEqual(
            {call["employee_id"] for call in self.kpi_results},
            {"EMP7"},
        )

    def test_dashboard_does_not_invent_employee_or_leave_balance(self):
        self.database["employee"].docs[0].pop("annual_leave_allowance_days")
        self.database["employee"].docs[0]["employee_id"] = "EMP7"
        self.database["employee"].docs[0]["_id"] = "EMP7"
        self.database["entitlement_leave"].docs[0].pop("days")

        result = get_employee_dashboard("EMP7", year=2026, month=12)
        self.assertIsNone(result["leave"]["annual_allowance_days"])
        self.assertIsNone(result["leave"]["used_days"])
        self.assertIsNone(result["leave"]["remaining_days"])

    def test_missing_employee_link_and_invalid_calendar_are_rejected(self):
        with self.assertRaises(HTTPException) as no_link:
            get_employee_dashboard("")
        self.assertEqual(no_link.exception.status_code, 403)

        with self.assertRaises(HTTPException) as invalid_month:
            get_employee_dashboard("EMP7", year=2026, month=13)
        self.assertEqual(invalid_month.exception.status_code, 400)

        with self.assertRaises(HTTPException) as missing_profile:
            get_employee_dashboard("EMP8")
        self.assertEqual(missing_profile.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
