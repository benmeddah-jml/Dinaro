"""Run against a running Vite dev/preview server.
Requires Python Playwright and Chromium (playwright install chromium).
BROWSER_EXECUTABLE optionally selects an existing Chromium binary.
Uses isolated, temporary browser contexts and synthetic data only.
"""
import os
from playwright.sync_api import sync_playwright, expect

URL = os.environ.get("DINARO_URL", "http://127.0.0.1:4173/")
EXEC = os.environ.get("BROWSER_EXECUTABLE")
DB_READ = """() => new Promise((resolve,reject)=>{
  const req=indexedDB.open('maliti-db',1);
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
    const db=req.result;
    const q=db.transaction('fixed_expenses').objectStore('fixed_expenses').getAll();
    q.onsuccess=()=>{resolve(q.result);db.close()};
    q.onerror=()=>reject(q.error);
  };
})"""
DB_SEED = """rows => new Promise((resolve,reject)=>{
  const req=indexedDB.open('maliti-db',1);
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
    const db=req.result;
    const tx=db.transaction('fixed_expenses','readwrite');
    for(const row of rows) tx.objectStore('fixed_expenses').put(row);
    tx.oncomplete=()=>{db.close();resolve()};
    tx.onerror=()=>reject(tx.error);
  };
})"""

def nav(page, name):
    page.locator("nav").get_by_role("button", name=name, exact=True).click()

def card(page, name):
    return page.get_by_text(name, exact=True).locator("xpath=../../..")

def open_page(browser, locale):
    page = browser.new_page(viewport={"width":390,"height":844}, locale=locale)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.locator("nav").wait_for()
    return page, errors

def verify_clean(page, errors):
    expect(page.locator("nav")).to_be_visible()
    assert not errors, errors

with sync_playwright() as p:
    args = {"args":["--no-sandbox"]}
    if EXEC:
        args["executable_path"] = EXEC
    browser = p.chromium.launch(**args)

    page, errors = open_page(browser, "ar-DZ")
    nav(page, "المصاريف")
    expect(page.get_by_text("المصاريف الشهرية", exact=True)).to_be_visible()
    assert page.evaluate(DB_READ) == []
    print("PASS fresh IndexedDB: empty expenses page")
    page.get_by_role("button", name="إضافة مصروف").click()
    page.locator("#expenseName").fill("اختبار الوقود")
    page.locator("#expenseAmount").fill("500")
    page.get_by_role("button", name="إضافة", exact=True).click()
    expect(page.get_by_text("اختبار الوقود", exact=True)).to_be_visible()
    assert page.evaluate(DB_READ)[0]["amount"] == 500
    verify_clean(page, errors)
    print("PASS adding a new expense: persisted, no render crash")

    row = card(page, "اختبار الوقود")
    expect(row.locator("input")).to_have_value("500")
    row.locator("input").fill("750")
    page.get_by_role("button", name="حفظ", exact=True).click()
    expect(page.get_by_role("button", name="حفظ", exact=True)).to_be_disabled()
    assert page.evaluate(DB_READ)[0]["amount"] == 750
    print("PASS edit and save expense amount")

    for name in ["الرئيسية", "الفواتير", "الديون", "الإعدادات", "المصاريف"]:
        nav(page, name)
        verify_clean(page, errors)
    expect(card(page, "اختبار الوقود").locator("input")).to_have_value("750")
    page.reload()
    page.locator("nav").wait_for()
    nav(page, "المصاريف")
    expect(card(page, "اختبار الوقود").locator("input")).to_have_value("750")
    verify_clean(page, errors)
    print("PASS navigation of five tabs and persistence after reload")

    row = card(page, "اختبار الوقود")
    row.get_by_role("button").nth(0).click()
    rename_input = page.locator("input").first
    rename_input.fill("وقود تجريبي")
    rename_input.locator("xpath=..").get_by_role("button").nth(0).click()
    expect(page.get_by_text("وقود تجريبي", exact=True)).to_be_visible()
    assert page.evaluate(DB_READ)[0]["name"] == "وقود تجريبي"
    print("PASS rename custom expense")

    page.once("dialog", lambda dialog: dialog.accept())
    card(page,"وقود تجريبي").get_by_role("button").nth(1).click()
    expect(page.get_by_text("وقود تجريبي", exact=True)).to_have_count(0)
    assert page.evaluate(DB_READ) == []
    verify_clean(page, errors)
    print("PASS delete expense and verify IndexedDB")
    page.context.close()

    page, errors = open_page(browser, "fr-FR")
    ts = "2025-01-01T00:00:00.000Z"
    rows = [
        {"id":"old-food","category":"food","amount":1200,"last_changed_month":"2025-01","created_at":ts,"updated_at":ts},
        {"id":"old-work","category":"work","amount":900,"last_changed_month":None,"created_at":ts,"updated_at":ts},
        {"id":"old-clothes","category":"clothes","amount":300,"last_changed_month":"2025-01","created_at":ts,"updated_at":ts},
        {"id":"old-custom","category":"custom","name":"Transport test","amount":400,"last_changed_month":"2025-01","created_at":ts,"updated_at":ts}
    ]
    page.evaluate(DB_SEED, rows)
    page.reload()
    page.locator("nav").wait_for()
    nav(page, "Dépenses")
    for name, amount in [("Alimentation",1200),("Travail",900),("Vêtements",300),("Transport test",400)]:
        expect(card(page,name).locator("input")).to_have_value(str(amount))
    expect(page.get_by_text("2 800 DA",exact=True)).to_be_visible()
    assert sorted(page.evaluate(DB_READ),key=lambda r:r["id"]) == sorted(rows,key=lambda r:r["id"])
    verify_clean(page, errors)
    print("PASS seeded legacy and custom records, translated UI, total and unchanged persisted data")
    card(page,"Alimentation").locator("input").fill("1500")
    page.get_by_role("button",name="Enregistrer",exact=True).click()
    expect(page.get_by_role("button",name="Enregistrer",exact=True)).to_be_disabled()
    result = {r["id"]:r for r in page.evaluate(DB_READ)}
    assert result["old-food"]["amount"] == 1500
    assert all(result[r["id"]] == r for r in rows if r["id"] != "old-food")
    page.reload()
    page.locator("nav").wait_for()
    nav(page, "Dépenses")
    expect(card(page,"Alimentation").locator("input")).to_have_value("1500")
    verify_clean(page, errors)
    print("PASS legacy expense update without modifying other records")
    browser.close()
