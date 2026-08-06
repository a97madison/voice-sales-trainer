"""Prompt-shape tests. No network: these assert on the text we hand the model.

Guards the bug where the homeowner's second-person facts ("Your name is Priya. You are with
Ironline.") leaked into the COACH prompt, where "you" is the trainee, so the coach told the rep to
introduce himself as Priya and pitch Ironline.
"""
import subprocess, sys, json, tempfile, os, shutil, re

SRC = os.path.join(os.path.dirname(__file__), "..", "public")
results = []
def check(name, ok, detail=""):
    results.append((name, ok, detail)); print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"   [{detail}]" if detail and not ok else ""))

tmp = tempfile.mkdtemp()
for f in os.listdir(SRC):
    if f.endswith(".js"):
        dst = os.path.join(tmp, f[:-3] + ".mjs")
        shutil.copy(os.path.join(SRC, f), dst)
for f in os.listdir(tmp):
    p = os.path.join(tmp, f)
    s = open(p).read()
    open(p, "w").write(re.sub(r'from "\./([a-z]+)\.js"', r'from "./\1.mjs"', s))

driver = os.path.join(tmp, "run.mjs")
open(driver, "w").write("""
import { coachPrompt, gradePrompt, homeownerPrompt } from "./prompt.mjs";
const setup = { name:"Priya", carrier:"Ironline", lines:[{data:40,price:60},{data:60,price:58}],
  internet:{speed:500,price:95}, tv:null, homePhone:null, total:213, ownsPhones:true,
  securityPackage:"SENTRY_PRO", personality:"driver" };
const persona = { id:"busy", label:"Busy Priya", blurb:"Rushing.", behavior:"Time-pressured." };
console.log(JSON.stringify({
  coach: coachPrompt({ persona, setup }),
  grade: gradePrompt(setup),
  homeowner: homeownerPrompt({ persona, difficulty:"normal", setup }),
}));
""")
out = subprocess.run([shutil.which("node"), driver], capture_output=True, text=True, cwd=tmp)
if out.returncode != 0:
    print("node failed:", out.stderr[:600]); sys.exit(1)
P = json.loads(out.stdout)

print("\n[coach prompt]")
coach = P["coach"]
check("no second-person homeowner facts leak in", "Your name is" not in coach and "You are with Ironline" not in coach,
      [l for l in coach.split("\n") if "Your name is" in l][:1])
check("homeowner named in third person", "Priya" in coach and "The homeowner" in coach)
check("states the trainee sells NORTHWIND", "NORTHWIND" in coach.upper())
check("names Ironline/Cascade as the competition, not the product",
      re.search(r"(competitor|current provider|competition)", coach, re.I) is not None)
check("forbids inventing a name for the trainee", re.search(r"[Nn]ever fill that blank with an invented name", coach) is not None)
check("still keeps 'My name's ___' in the taught intro", "My name's ___" in coach)

print("\n[grade prompt]")
grade = P["grade"]
check("no second-person leak in grader", "Your name is" not in grade,
      [l for l in grade.split("\n") if "Your name is" in l][:1])

print("\n[homeowner prompt]")
ho = P["homeowner"]
check("homeowner still gets second person (it IS them)", "Your name is Priya" in ho)
check("homeowner still told their carrier", "You are with Ironline" in ho)

passed = sum(1 for _, ok, _ in results if ok)
print(f"\n{'='*54}\n{passed}/{len(results)} passed")
fails = [(n, d) for n, ok, d in results if not ok]
if fails:
    print("\nFAILURES:")
    for n, d in fails: print(f"  - {n}   {d}")
shutil.rmtree(tmp, ignore_errors=True)
sys.exit(1 if fails else 0)
