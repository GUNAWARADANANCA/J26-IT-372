"""Employee-scoped dashboard data assembled from existing PostAssist records."""

from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime, time, timedelta
from typing import Any

from fastapi import HTTPException

from attendance import colombo_now
from db import get_db
from kpi_dashboard_service import get_dashboard_data


def _plain(value: Any) -> Any:
    if isinstance(value, (date, datetime, time)):
        return value.isoformat()
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def _record(doc: dict, fields: tuple[str, ...]) -> dict:
    result = {key: _plain(doc.get(key)) for key in fields if key in doc}
    if doc.get("_id") is not None:
        result["id"] = str(doc["_id"])
    return result


def _row_for(employee_id: str, data: dict) -> dict | None:
    return next(
        (
            row
            for row in data.get("employee_rows", [])
            if str(row.get("employee_id") or "") == employee_id
        ),
        None,
    )


def _kpi_period(employee_id: str, start: date, end: date) -> tuple[dict | None, dict]:
    result = get_dashboard_data(
        period_type="all",
        start_date=start.isoformat(),
        end_date=end.isoformat(),
        employee_id=employee_id,
    )
    return _row_for(employee_id, result), result


def _task_rows(employee_id: str, db, now: datetime) -> list[dict]:
    cursor = (
        db["daily_kpi_log"]
        .find({"employee_id": employee_id})
        .sort("date", -1)
        .limit(90)
    )
    tasks = []
    for log in cursor:
        day = str(log.get("date") or "")[:10]
        task_items = log.get("task_items")
        if isinstance(task_items, list) and task_items:
            for index, task in enumerate(task_items):
                if not isinstance(task, dict):
                    continue
                title = str(task.get("title") or task.get("task_type") or "").strip()
                if not title:
                    continue
                due_time = str(task.get("due_time") or "").strip()
                overdue = False
                if not task.get("completed") and day and due_time:
                    try:
                        due = datetime.combine(date.fromisoformat(day), time.fromisoformat(due_time))
                        overdue = due < now.replace(tzinfo=None)
                    except ValueError:
                        overdue = False
                tasks.append({
                    "id": str(task.get("id") or f"{day}-{index}"),
                    "title": title,
                    "task_type": _plain(task.get("task_type")),
                    "assignment_date": day,
                    "deadline": due_time or None,
                    "priority": _plain(task.get("priority")),
                    "status": "Completed" if task.get("completed") else "Pending",
                    "completed": bool(task.get("completed")),
                    "overdue": overdue,
                    "route_id": _plain(task.get("route_id")),
                    "estimated_duration": _plain(task.get("estimated_duration")),
                    "description": _plain(task.get("notes") or task.get("description")),
                })
            continue

        assigned = int(log.get("assigned_work_count") or 0)
        if assigned <= 0:
            continue
        completed = min(assigned, max(0, int(log.get("completed_work_count") or 0)))
        pending = max(0, int(log.get("uncompleted_work_count") or assigned - completed))
        title = str(log.get("primary_task_type") or "").strip()
        if not title:
            title = "Daily work allocation"
        due_time = str(log.get("expected_completion_time") or "").strip()
        overdue = False
        if pending and day and due_time:
            try:
                due = datetime.combine(date.fromisoformat(day), time.fromisoformat(due_time))
                overdue = due < now.replace(tzinfo=None)
            except ValueError:
                overdue = False
        tasks.append({
            "id": str(log.get("_id") or f"{employee_id}-{day}"),
            "title": title,
            "task_type": title,
            "assignment_date": day,
            "deadline": due_time or None,
            "priority": _plain(log.get("priority")),
            "status": "Completed" if pending == 0 else "In progress" if completed else "Pending",
            "completed": pending == 0,
            "overdue": overdue,
            "assigned_count": assigned,
            "completed_count": completed,
            "pending_count": pending,
            "route_id": _plain(log.get("route_id")),
            "estimated_duration": None,
            "description": _plain(log.get("notes")),
        })
    return tasks[:60]


def get_employee_dashboard(employee_id: str, year: int | None = None, month: int | None = None) -> dict:
    """Return only the signed-in employee's own profile and operational records."""
    clean_id = str(employee_id or "").strip()
    if not clean_id:
        raise HTTPException(status_code=403, detail="This account is not linked to an employee profile.")

    db = get_db()
    employee = db["employee"].find_one({"employee_id": clean_id})
    if employee is None:
        employee = db["employee"].find_one({"_id": clean_id})
    if employee is None:
        raise HTTPException(status_code=404, detail="The linked employee profile could not be found.")

    now = colombo_now()
    today = now.date()
    month_start = today.replace(day=1)
    current_row, current_data = _kpi_period(clean_id, month_start, today)

    previous_month_end = month_start - timedelta(days=1)
    previous_month_start = previous_month_end.replace(day=1)
    previous_row, _ = _kpi_period(clean_id, previous_month_start, previous_month_end)
    current_score = current_row.get("kpi_score") if current_row else None
    previous_score = previous_row.get("kpi_score") if previous_row else None
    delta = (
        round(float(current_score) - float(previous_score), 2)
        if current_score is not None and previous_score is not None
        else None
    )

    calendar_year = year if year is not None else today.year
    calendar_month = month if month is not None else today.month
    if not 1 <= calendar_month <= 12 or not 1 <= calendar_year <= 9999:
        raise HTTPException(status_code=400, detail="Select a valid calendar month.")
    calendar_start = date(calendar_year, calendar_month, 1)
    calendar_end = date(calendar_year, calendar_month, monthrange(calendar_year, calendar_month)[1])

    attendance_fields = (
        "date", "attendance_status", "check_in_type", "check_in_time", "check_out_time",
        "fingerprint_in", "fingerprint_out", "working_duration", "late_minutes",
        "late_duration", "attendance_type", "source",
    )
    attendance_cursor = (
        db["attendance_log"]
        .find({
            "employee_id": clean_id,
            "date": {"$gte": calendar_start.isoformat(), "$lte": calendar_end.isoformat()},
        })
        .sort("date", -1)
        .limit(62)
    )
    attendance_records = [_record(row, attendance_fields) for row in attendance_cursor]
    today_record = db["attendance_log"].find_one({"employee_id": clean_id, "date": today.isoformat()})

    leave_fields = (
        "leave_type", "from_date", "to_date", "status", "days", "leave_days",
        "reason", "remarks", "created_at",
    )
    leave_cursor = (
        db["entitlement_leave"]
        .find({"employee_id": clean_id})
        .sort("from_date", -1)
        .limit(100)
    )
    leave_records = [_record(row, leave_fields) for row in leave_cursor]
    pending_leaves = [
        row for row in leave_records if str(row.get("status") or "").lower() == "pending"
    ]
    approved_leaves = [
        row for row in leave_records if str(row.get("status") or "").lower() == "approved"
    ]

    allowance = next(
        (
            employee.get(key)
            for key in ("annual_leave_allowance_days", "annual_leave_entitlement", "annual_leave_allowance")
            if employee.get(key) is not None
        ),
        None,
    )
    used_days = employee.get("annual_leave_used_days")
    if used_days is None:
        reported_days = []
        for leave in approved_leaves:
            if str(leave.get("leave_type") or "").lower() != "annual leave":
                continue
            value = leave.get("days", leave.get("leave_days"))
            if value is not None:
                try:
                    reported_days.append(float(value))
                except (TypeError, ValueError):
                    continue
        used_days = sum(reported_days) if reported_days else None
    try:
        allowance = float(allowance) if allowance is not None else None
        used_days = float(used_days) if used_days is not None else None
    except (TypeError, ValueError):
        allowance = None
        used_days = None
    remaining_days = (
        max(0, allowance - used_days)
        if allowance is not None and used_days is not None
        else None
    )

    tasks = _task_rows(clean_id, db, now)
    overdue_tasks = sum(1 for task in tasks if task["overdue"])
    pending_tasks = sum(1 for task in tasks if not task["completed"])
    attendance_month = [
        row for row in attendance_records
        if str(row.get("date") or "").startswith(f"{today.year:04d}-{today.month:02d}-")
    ]
    late_arrivals = sum(
        1 for row in attendance_month
        if str(row.get("attendance_status") or row.get("check_in_type") or "").lower() == "late"
    )

    employee_profile = {
        "employee_id": str(employee.get("employee_id") or employee.get("_id") or clean_id),
        "employee_name": str(employee.get("employee_name") or ""),
        "designation": str(employee.get("designation") or ""),
        "post_office": str(employee.get("post_office") or ""),
        "department": str(employee.get("department") or employee.get("work_category") or ""),
        "employment_status": str(employee.get("employment_status") or employee.get("status") or ""),
        "promotion_eligible": _plain(employee.get("promotion_eligible")),
        "profile_image": str(employee.get("profile_image") or employee.get("photo_url") or employee.get("avatar") or ""),
    }

    reminders = []
    if overdue_tasks:
        reminders.append({
            "type": "overdue",
            "title": "Overdue assigned work",
            "detail": f"{overdue_tasks} task(s) have passed their recorded deadline.",
            "href": "#tasks",
        })
    if pending_tasks:
        reminders.append({
            "type": "tasks",
            "title": "Open assigned work",
            "detail": f"{pending_tasks} task(s) remain incomplete in recent work logs.",
            "href": "#tasks",
        })
    if pending_leaves:
        reminders.append({
            "type": "leave",
            "title": "Leave request awaiting review",
            "detail": f"{len(pending_leaves)} request(s) are pending.",
            "href": "#leave",
        })

    return {
        "employee": employee_profile,
        "period": {
            "start_date": month_start.isoformat(),
            "end_date": today.isoformat(),
        },
        "performance": {
            "current": current_row,
            "previous_month": previous_score,
            "change": delta,
            "formula": current_data.get("formula"),
        },
        "attendance": {
            "today": _record(today_record, attendance_fields) if today_record else None,
            "monthly_percentage": (current_data.get("summary") or {}).get("attendance_rate"),
            "late_arrivals": late_arrivals,
            "records": attendance_records,
        },
        "leave": {
            "annual_allowance_days": allowance,
            "used_days": used_days,
            "remaining_days": remaining_days,
            "pending_count": len(pending_leaves),
            "requests": leave_records,
        },
        "calendar": {
            "year": calendar_year,
            "month": calendar_month,
            "attendance_dates": sorted({
                str(row.get("date")) for row in attendance_records if row.get("date")
            }),
            "approved_leave": [
                row for row in approved_leaves
                if str(row.get("from_date") or "")[:10] <= calendar_end.isoformat()
                and str(row.get("to_date") or "")[:10] >= calendar_start.isoformat()
            ],
        },
        "tasks": tasks,
        "reminders": reminders,
        "reviews": [],
        "delivery_workflow_available": False,
    }
