#!/usr/bin/env bash
input=$(cat)
read_field() { printf '%s' "$input" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const j=JSON.parse(d);process.stdout.write(String(process.argv[1].split(".").reduce((o,k)=>o?.[k],j)??""))}catch{}})' "$1"; }
cmd=$(read_field tool_input.command)
cwd=$(read_field cwd)
[ -z "$cmd" ] && exit 0

decide() {
  node -e 'console.log(JSON.stringify({hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:process.argv[1],permissionDecisionReason:process.argv[2]}}))' "$1" "$2"
  exit 0
}

if printf '%s' "$cmd" | grep -qE '(^|[;&|(]\s*)git(\s+-C\s+\S+)?\s+push'; then
  if printf '%s' "$cmd" | grep -qE 'push[^;&|]*[[:space:]:](refs/heads/)?main([[:space:]]|$)'; then
    decide deny "Pushing to main is not allowed. Push a feature branch and open a PR."
  fi
  if printf '%s' "$cmd" | grep -qE 'push[^;&|]*(--force|\s-f(\s|$)|\s\+)'; then
    decide deny "Agents never force-push. If one is really needed, stop and tell Tim why, with the exact command, and let him run it."
  fi
  if ! printf '%s' "$cmd" | grep -qE 'push([[:space:]]+-[^[:space:]]+)*[[:space:]]+[^-[:space:]][^[:space:]]*[[:space:]]+[^[:space:]]'; then
    dir=$(printf '%s' "$cmd" | sed -nE 's/.*git[[:space:]]+-C[[:space:]]+([^[:space:]]+)[[:space:]]+push.*/\1/p')
    [ -z "$dir" ] && dir=$(printf '%s' "$cmd" | sed -nE 's/^[[:space:]]*cd[[:space:]]+([^;&|[:space:]]+).*/\1/p')
    [ -n "$dir" ] && [ "${dir#/}" = "$dir" ] && dir="$cwd/$dir"
    branch=$(git -C "${dir:-$cwd}" branch --show-current 2>/dev/null)
    if [ "$branch" = "main" ]; then
      decide deny "That push would go from main. Work on a feature branch and open a PR."
    fi
  fi
fi

exit 0
