answers = july_ads.merge(llm, on="id")  # ←

print("строк:", len(answers))
score("LLM", answers.verdict == 1, answers.fraud)
