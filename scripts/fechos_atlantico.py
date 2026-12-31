"""Cria ficheiros cumulativos de demonstração sem escrever na base de dados."""
import calendar
import random
from zipfile import ZipFile, ZIP_DEFLATED

import empresa_grande as demo
from semestre_atlantico import MONTHS


def packs():
    sample = demo.datasets()
    prior = {(row[0], row[1]): int(row[3])
             for row in (line.split(";") for line in sample["HISTORICO"][1:])}
    sales = [sample["REALIZADOS"][0]]
    ops = [sample["OPERACIONAL"][0]]
    rng = random.Random(2027)
    for i, period in enumerate(MONTHS):
        release = f"2027-{i+1:02}-01"
        stamp = release+"T00:00:00Z"
        year, month = map(int, period.split("-"))
        days = calendar.monthrange(year, month)[1]
        for j in range(1, 1001):
            code = f"AT-{j:04}"
            base = prior[code, f"{year-1:04}-{month:02}"]
            requested = round(base * rng.uniform(.93, 1.14))
            delay = rng.randint(2, 9)
            lost = round(requested*rng.uniform(.06, .15)) if delay == 9 else 0
            ontime = round((requested-lost)*rng.uniform(.91, 1))
            stock = 0 if lost else round(requested*rng.uniform(.12, .48))
            sales.append(f"{code};{period};{requested};un;{stamp}")
            ops.append(f"{code};{period};un;{requested};{ontime};{days if requested else 0};"
                       f"{3 if lost else 0};{stock};{round(requested*.4)};{lost};{delay};{stamp}")
        yield release, period, "\n".join(sales)+"\n", "\n".join(ops)+"\n"


if __name__ == "__main__":
    folder = demo.ROOT/"output"/"semestre"
    folder.mkdir(exist_ok=True, parents=True)
    with ZipFile(folder/"Atlantico-2027.zip", "w", ZIP_DEFLATED) as archive:
        archive.write(demo.ROOT/"docs"/"validacao"/"semestre-2027.md","Guia.md")
        for release, period, sales, ops in packs():
            archive.writestr(f"{release}/realizados-ate-{period}.csv", sales)
            archive.writestr(f"{release}/operacional-ate-{period}.csv", ops)
