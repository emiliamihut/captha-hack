import argparse
import asyncio
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from dotenv import dotenv_values
from playwright.async_api import Error as PlaywrightError
from playwright.async_api import Locator, Page, Route, async_playwright

os.environ.setdefault("ANONYMIZED_TELEMETRY", "false")

from browser_use import ActionResult, Agent, Browser, ChatAnthropic, Tools


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = "claude-sonnet-5-5"
START_LABEL = "Start verification"
RETRY_LABEL = "Try again"
RESULT_PANEL = '#outcome [data-verdict]'


async def highlight(element: Locator, color: str) -> None:
    await element.wait_for(state="visible", timeout=10_000)
    await element.highlight(style=f"outline: 4px solid {color}; border-radius: 6px")
    await asyncio.sleep(0.9)
    await element.hide_highlight()


async def open_ecou(page: Page, origin: str) -> str:
    if page.url == f"{origin}/":
        link = page.locator('#probes a[href="/ecou/"]')
        await highlight(link, "#ff8b38")
        await link.click(timeout=5_000)
        await page.wait_for_url(f"{origin}/ecou/", timeout=5_000)

    if page.url != f"{origin}/ecou/":
        raise RuntimeError("Pagina Ecou nu s-a deschis.")
    await highlight(page.get_by_role("button", name=START_LABEL, exact=True), "#26c8af")
    return f"Pagina Ecou este deschisă. Participanta poate apăsa «{START_LABEL}»."


def demo_tools(page: Page, origin: str, *, read_only: bool) -> Tools:
    default_actions = Tools().registry.registry.actions
    tools = Tools(exclude_actions=[name for name in default_actions if name != "done"])

    if read_only:
        @tools.action("Citește rezultatul afișat după ce participanta a terminat proba Ecou.")
        async def read_ecou_result() -> ActionResult:
            if page.url != f"{origin}/ecou/":
                return ActionResult(error="Pagina Ecou trebuie să rămână deschisă.")
            panel = page.locator(RESULT_PANEL)
            await highlight(panel, "#9b7afa")
            return ActionResult(extracted_content=await panel.inner_text())
    else:
        @tools.action("Evidențiază și deschide cardul Ecou de pe pagina principală.")
        async def open_ecou_page() -> ActionResult:
            return ActionResult(extracted_content=await open_ecou(page, origin))

    return tools


async def run_demo(args: argparse.Namespace, api_key: str | None, model: str) -> None:
    origin = f"http://127.0.0.1:{args.port}"
    with TemporaryDirectory(prefix="ecou-browser-") as profile:
        async with async_playwright() as playwright:
            executable = args.chrome or Path(playwright.chromium.executable_path)
            if not executable.is_file():
                raise RuntimeError("Instalează Chromium cu «python -m playwright install chromium».")

            browser = Browser(
                executable_path=str(executable), user_data_dir=profile,
                headless=args.smoke, keep_alive=True, highlight_elements=False,
                allowed_domains=["127.0.0.1"], enable_default_extensions=False,
            )
            try:
                await browser.start()
                connection = await playwright.chromium.connect_over_cdp(browser.cdp_url)
                context = connection.contexts[0]
                page = context.pages[0]

                async def local_requests(route: Route) -> None:
                    if route.request.url.startswith(f"{origin}/"):
                        await route.continue_()
                    else:
                        await route.abort()

                await context.route("**/*", local_requests)
                path = "/" if args.claude or args.smoke else "/ecou/"
                await page.goto(f"{origin}{path}", wait_until="domcontentloaded", timeout=10_000)

                if args.smoke:
                    print(await open_ecou(page, origin))
                    return

                if args.claude:
                    claude = ChatAnthropic(model=model, api_key=api_key, timeout=30, max_retries=1)
                    settings = dict(
                        llm=claude, browser=browser, max_actions_per_step=1, max_failures=2,
                        step_timeout=60, enable_planning=False, use_judge=False,
                    )
                    navigator = Agent(
                        task="Folosește open_ecou_page pentru a deschide Ecou. După aceea "
                        "încheie cu done și spune pe scurt în română ce buton trebuie apăsat.",
                        tools=demo_tools(page, origin, read_only=False), **settings,
                    )
                    navigation = await navigator.run(max_steps=4)
                    if page.url != f"{origin}/ecou/":
                        errors = [error for error in navigation.errors() if error]
                        raise RuntimeError(errors[-1] if errors else "Claude nu a deschis pagina Ecou.")

                await page.get_by_role("button", name=START_LABEL, exact=True).wait_for(state="visible", timeout=10_000)

                result = page.locator(RESULT_PANEL)
                retry = page.get_by_role("button", name=RETRY_LABEL, exact=True)
                for run in range(1, args.runs + 1):
                    if run > 1:
                        if not await retry.is_visible():
                            print("No attempts remaining.", flush=True)
                            break
                        await retry.click(timeout=5_000)
                        await page.locator('.ecou-board').wait_for(state="visible", timeout=10_000)
                    else:
                        print(f"\nIn the browser, click ‘{START_LABEL}’.", flush=True)

                    print(f"Run {run}/{args.runs}. Draw each shape twice and click ‘Submit drawings’.", flush=True)
                    await result.wait_for(state="visible", timeout=300_000)
                    print(f"Run {run}/{args.runs}: {await result.inner_text()}", flush=True)

                if args.claude:
                    reporter = Agent(
                        task="Folosește read_ecou_result pentru a citi rezultatul. Apoi folosește done "
                        "și rezumă în română ce afișează pagina, fără să deduci un verdict absent.",
                        tools=demo_tools(page, origin, read_only=True), **settings,
                    )
                    report = await reporter.run(max_steps=4)
                    if summary := report.final_result():
                        print(f"\nRezumat Claude:\n{summary}")
                    if not report.is_successful():
                        raise RuntimeError("Claude nu a terminat rezumatul. Rezultatul Ecou este afișat mai sus.")
                    await asyncio.to_thread(input, "\nApasă Enter pentru a închide browserul. ")
            finally:
                await browser.kill()


def main() -> None:
    parser = argparse.ArgumentParser(description="Demo local Ecou cu Chromium.")
    parser.add_argument("--port", type=int, default=3000, help="Portul aplicației locale (implicit 3000).")
    parser.add_argument("--chrome", type=Path, help="Calea către un Chrome deja instalat.")
    parser.add_argument("--runs", type=int, choices=range(1, 6), default=5,
                        help="Numărul de runde în aceeași sesiune (implicit 5).")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--smoke", action="store_true", help="Verifică navigarea și se oprește.")
    mode.add_argument("--claude", action="store_true", help="Folosește Claude pentru navigare și rezumat.")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port trebuie să fie între 1 și 65535.")

    api_key = None
    model = DEFAULT_MODEL
    if args.claude:
        config = dotenv_values(ROOT / ".env")
        api_key = os.getenv("ANTHROPIC_API_KEY") or config.get("ANTHROPIC_API_KEY")
        model = os.getenv("CLAUDE_MODEL") or config.get("CLAUDE_MODEL") or DEFAULT_MODEL
        if not api_key or not api_key.strip():
            parser.exit(2, "Adaugă ANTHROPIC_API_KEY în .env sau în mediul terminalului.\n")

    try:
        asyncio.run(run_demo(args, api_key, model))
    except KeyboardInterrupt:
        parser.exit(130)
    except (PlaywrightError, RuntimeError) as error:
        parser.exit(1, f"Demo Ecou: {error}\n")


if __name__ == "__main__":
    main()
