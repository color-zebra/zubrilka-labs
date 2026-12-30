"""На каких строках обучали модель. Модель хранит следы: сколько строк видела и какими они были в среднем."""


def regression_saw(model, table):
    """Конвейер StandardScaler + LogisticRegression: table — столбцы признаков, на которых его должны были обучить."""
    scaler = model[0]
    return int(scaler.n_samples_seen_) == len(table) and abs(scaler.mean_ - table.mean().to_numpy(dtype=float)).max() < 1e-6


def tree_saw(model, prices):
    """Дерево для цены: в самом первом его узле лежат все квартиры и их средняя цена."""
    root = model.tree_
    return int(root.n_node_samples[0]) == len(prices) and abs(root.value[0][0][0] - prices.mean()) < 0.5
