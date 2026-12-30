alarms = result[result.fraud == 0].groupby("district").marked.mean()  # ←

print(alarms)
