"""Путь одной квартиры по дереву словами."""
from .check import money

NAMES = {"rooms": "комнат", "area": "площадь", "year": "год постройки", "floor": "этаж", "metro": "минут до метро"}


def explain(tree, row):
    """Печатает вопросы, которые дерево задало этой строке, и его ответ."""
    nodes, values, node, number = tree.tree_, row.iloc[0], 0, 1
    while nodes.children_left[node] != -1:
        column, border = row.columns[nodes.feature[node]], nodes.threshold[node]
        yes = float(values[column]) <= border
        if column.startswith("district_"):
            print(f"{number}. Это {column.removeprefix('district_')}? {'Нет' if yes else 'Да'}.")
        else:
            print(f"{number}. {NAMES[column].capitalize()} — не больше {f'{border:g}'.replace('.', ',')}? {'Да' if yes else 'Нет'}.")
        node, number = (nodes.children_left if yes else nodes.children_right)[node], number + 1
    print(f"Ответ: {money(nodes.value[node][0][0])}. Это средняя цена тех, кто при обучении ответил так же. Квартир в этом листе: {nodes.n_node_samples[node]}.")
