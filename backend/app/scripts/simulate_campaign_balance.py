"""Print JSON balance evidence without mutating the game database."""
import argparse
import json
from app.services.campaign_balance import CANONICAL_NUMBERS, RNG, analyze_layouts, simulate_loadout_curve


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--trials", type=int, default=2000)
    parser.add_argument("--pattern", action="append", default=["line"])
    parser.add_argument("--layouts", type=int, default=24)
    args = parser.parse_args()
    layouts = [RNG.sample(CANONICAL_NUMBERS, 16) for _ in range(args.layouts)]
    print(json.dumps({
        "loadout_curve": simulate_loadout_curve(trials=args.trials, patterns=tuple(args.pattern)),
        "layout_probe": analyze_layouts(layouts, trials=args.trials, patterns=tuple(args.pattern)),
        "interpretation": "A layout spread is a signal for more trials, not an intrinsic luck stat. Segment live telemetry by level, pattern, Axo, aids and sample size.",
    }, indent=2))


if __name__ == "__main__":
    main()
