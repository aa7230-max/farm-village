#!/usr/bin/env python3
"""Browser Use 스모크 테스트 (선택 도구, 게임 런타임 아님).

사용법:
  pip install browser-use   # 필요할 때만 설치
  GAME_URL=https://aa7230-max.github.io/dandab-card/game.html python3 browser_use_smoke.py
키가 필요하면 환경변수로만 넣으세요. 코드에 키를 적지 마세요.
"""
import asyncio, os, sys

async def main():
    url = os.environ.get("GAME_URL", "")
    if not url:
        print("GAME_URL 환경변수를 넣어주세요."); return 2
    try:
        from browser_use import Agent
    except ImportError:
        print("browser-use가 없어요. pip install browser-use 후 다시 실행하세요."); return 2
    # 모델/키 설정은 browser-use 문서대로 환경변수로. 여기서는 작업만 정의합니다.
    task = f"{url} 를 열고, 로딩 화면이 사라지고 메뉴가 보이는지, 콘솔 오류가 있는지 확인해줘. 연동 버튼이 보이면 눌러서 설정 창이 열리는지도 확인해줘."
    agent = Agent(task=task)
    result = await agent.run()
    print(result)
    return 0

if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
