import asyncio

import pytest

from harness import Booter
from trackpad_tools import Run


@pytest.fixture
async def boot():
    """boot(**setari) porneste serviciul pe un port liber; la sfarsitul testului e oprit."""
    booter = Booter()
    yield booter
    await booter.close()


@pytest.fixture
async def spawn():
    """spawn(argumente, mediu) porneste un program; la sfarsitul testului e oprit."""
    runs = []

    async def start(args, env, stdin: bool = False) -> Run:
        process = await asyncio.create_subprocess_exec(
            *map(str, args), env=env,
            stdin=asyncio.subprocess.PIPE if stdin else asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        run = Run(process)
        runs.append(run)
        return run

    yield start
    for run in runs:
        if run.process.returncode is None:
            run.process.kill()
        await run.process.wait()
