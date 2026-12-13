---
title: '8 Kiến Trúc RAG: Từ Naive RAG Đến Agentic RAG, Khi Nào Dùng Cái Nào'
description: 'Naive, Multi-Query, Hybrid Search, Self-RAG, Corrective RAG, GraphRAG, Agentic và Multi-Hop RAG: mỗi kiến trúc sửa điểm yếu nào của RAG cơ bản, chạy ra sao, tốn bao nhiêu và nên bắt đầu từ đâu.'
date: '2026-12-13'
series: ai
seriesOrder: 4
author: hunghg255
image: https://blog.hunghg.me/blogs/rag-architectures.png
tags: ['ai', 'rag', 'llm', 'vector-search', 'bm25', 'agents', 'graphrag']
---

# 8 Kiến Trúc RAG: Từ Naive RAG Đến Agentic RAG

## **Mỗi kiến trúc sửa một điểm yếu của RAG cơ bản. Hiểu điểm yếu trước, chọn kiến trúc sau.**

---

<img data-zoomable src="/blogs/rag-architectures.png" alt="8 kiến trúc RAG từ Naive đến Agentic" />

RAG (Retrieval-Augmented Generation) là cách phổ biến nhất để LLM trả lời dựa trên dữ liệu của bạn: tìm vài đoạn tài liệu liên quan, ghép vào prompt, rồi để model trả lời. Bản demo dựng trong một buổi chiều. Nhưng khi đưa cho người dùng thật, nó bắt đầu hỏng theo những cách rất giống nhau: câu trả lời thiếu ý, trích sai tài liệu, hoặc bó tay trước câu hỏi phải suy luận qua nhiều bước.

Bài này đi qua **8 kiến trúc RAG**, xếp từ đơn giản đến phức tạp. Với mỗi kiến trúc: nó sửa điểm yếu nào, chạy ra sao, khi nào nên dùng, cái giá phải trả, kèm hình minh họa và một đoạn mã giả ngắn.

Cách chia 8 kiến trúc lấy cảm hứng từ bộ slide về RAG của [AI Engineering trên X](https://x.com/AIEngineering_/status/2131646193847636434). Hình trong bài được vẽ lại, phần giải thích và lời khuyên là của mình.

> [!TIP]
> **Tóm tắt**
> - RAG cơ bản hỏng ở 3 chỗ: **tìm thiếu**, **tìm phải tài liệu kém**, và **câu hỏi nhiều bước**.
> - Tìm thiếu: dùng **Multi-Query** hoặc **Hybrid Search** (vector + BM25, trộn bằng RRF).
> - Tài liệu kém: dùng **Self-RAG** hoặc **Corrective RAG** để chấm tài liệu trước khi tin.
> - Câu hỏi nhiều bước: dùng **Multi-Hop**, **GraphRAG** hoặc **Agentic RAG**.
> - Thứ tự nên làm: Naive RAG + bộ câu hỏi kiểm thử → Hybrid + rerank → đo xem lỗi còn lại rơi vào nhóm nào → mới thêm kiến trúc phức tạp.

---

## Mục lục

1. [Vì sao RAG cơ bản chưa đủ](#vi-sao-rag-co-ban-chua-du)
2. [Naive RAG](#1-naive-rag-ban-nen)
3. [Multi-Query RAG](#2-multi-query-rag-hoi-lai-theo-nhieu-cach)
4. [Hybrid Search RAG](#3-hybrid-search-rag-nghia-cong-tu-khoa)
5. [Self-RAG](#4-self-rag-mo-hinh-tu-kiem-tra)
6. [Corrective RAG](#5-corrective-rag-cham-tai-lieu-truoc-khi-dung)
7. [GraphRAG](#6-graphrag-di-theo-quan-he)
8. [Agentic RAG](#7-agentic-rag-de-agent-tu-lap-ke-hoach)
9. [Multi-Hop RAG](#8-multi-hop-rag-tim-qua-nhieu-buoc-noi-tiep)
10. [Bảng so sánh](#bang-so-sanh)
11. [Nên chọn thế nào, bắt đầu từ đâu](#nen-chon-the-nao-bat-dau-tu-dau)

---

## Vì sao RAG cơ bản chưa đủ

Một hệ RAG cơ bản chạy theo 6 bước:

1. Nhận câu hỏi của người dùng.
2. Biến câu hỏi thành vector (embedding).
3. Tìm trong vector database những đoạn văn có vector gần nhất.
4. Lấy top-k đoạn.
5. Ghép các đoạn đó vào prompt.
6. LLM đọc prompt và trả lời.

Câu trả lời chỉ tốt bằng những đoạn được tìm thấy ở bước 3 và 4. LLM giỏi đến đâu cũng không trả lời đúng được nếu tài liệu đúng không nằm trong prompt. Từ đó sinh ra ba kiểu lỗi:

| Kiểu lỗi | Biểu hiện | Ví dụ |
| --- | --- | --- |
| **Tìm thiếu** | Tài liệu đúng có trong kho nhưng không lọt vào top-k | Hỏi "lỗi 429" nhưng tìm theo nghĩa lại trả về bài nói chung về lỗi mạng |
| **Tìm phải tài liệu kém** | Đoạn tìm được không liên quan, lỗi thời hoặc sai, và LLM vẫn tin | Kho chỉ có tài liệu phiên bản cũ, câu trả lời sai mà nghe rất tự tin |
| **Câu hỏi nhiều bước** | Câu trả lời nằm rải ở nhiều tài liệu, phải nối lại mới ra | "Thủ đô của nước nơi Python ra đời là gì?" |

8 kiến trúc dưới đây, mỗi cái nhắm vào một hoặc vài ô trong bảng này.

---

## 1. Naive RAG: bản nền

<img data-zoomable src="/blogs/rag-01-naive.png" alt="Sơ đồ Naive RAG: pha offline lập chỉ mục và pha online trả lời câu hỏi" />

### Cách hoạt động

Naive RAG có hai pha:

- **Pha offline (lập chỉ mục):** cắt tài liệu thành các đoạn (chunk), thường vài trăm token mỗi đoạn, có phần gối đầu (overlap) để không mất ngữ cảnh ở chỗ cắt. Mỗi đoạn được embed thành vector và lưu vào vector database cùng metadata (nguồn, ngày, tiêu đề).
- **Pha online (truy vấn):** embed câu hỏi bằng cùng model embedding, lấy k đoạn có vector gần nhất (thường đo bằng cosine similarity), ghép vào prompt rồi gọi LLM.

```python
def naive_rag(question: str, k: int = 5) -> str:
    q_vec = embed(question)
    chunks = vector_db.search(q_vec, top_k=k)
    context = "\n\n".join(c.text for c in chunks)
    prompt = f"Dựa vào tài liệu sau, trả lời câu hỏi.\n\n{context}\n\nCâu hỏi: {question}"
    return llm(prompt)
```

### Khi nào dùng

- Bản thử đầu tiên để xem bài toán có làm được không.
- Kho tài liệu nhỏ, sạch, ít trùng lặp.
- Câu hỏi tra cứu trực tiếp, kiểu "chính sách nghỉ phép là gì?".

### Đánh đổi

Rẻ, nhanh, dễ làm, dễ gỡ lỗi. Nhưng chất lượng phụ thuộc hết vào **một lần tìm**: tìm sai thì LLM trả lời sai, và hệ thống không có cơ chế nào để biết mình đã tìm sai.

> [!NOTE]
> Dù định dùng kiến trúc nào, hãy dựng Naive RAG trước và **đo** nó. Đây là mốc so sánh để biết các kiến trúc phía sau có thật sự đáng tiền không. Nhiều lỗi "RAG kém" thật ra nằm ở cách cắt đoạn: đoạn quá dài thì loãng, quá ngắn thì mất ngữ cảnh, cắt giữa bảng hay giữa đoạn code thì vô nghĩa.

---

## 2. Multi-Query RAG: hỏi lại theo nhiều cách

<img data-zoomable src="/blogs/rag-02-multi-query.png" alt="Sơ đồ Multi-Query RAG: LLM viết lại câu hỏi thành 3 bản, tìm riêng rồi gộp" />

### Vấn đề nó giải quyết

Người dùng hỏi ngắn và mơ hồ. "App chạy chậm" có thể là chuyện hiệu năng frontend, độ trễ API hay thời gian tải trang. Một vector duy nhất của câu hỏi chỉ trúng một vùng trong không gian embedding, và bỏ lỡ tài liệu dùng từ khác.

### Cách hoạt động

1. LLM viết lại câu hỏi thành vài phiên bản khác nhau (thường 3 đến 5), mỗi bản nhìn từ một góc.
2. Tìm riêng cho từng phiên bản.
3. Gộp các kết quả và bỏ đoạn trùng. Có thể xếp hạng lại bằng RRF (xem phần Hybrid bên dưới), biến thể này hay được gọi là RAG-Fusion.
4. Ghép prompt và gọi LLM như bình thường.

```python
def multi_query_rag(question: str, n: int = 3, k: int = 5) -> str:
    variants = llm(
        f"Viết lại câu hỏi sau thành {n} cách hỏi khác nhau, mỗi dòng một câu:\n{question}"
    ).splitlines()
    seen, chunks = set(), []
    for q in [question, *variants]:
        for c in vector_db.search(embed(q), top_k=k):
            if c.id not in seen:
                seen.add(c.id)
                chunks.append(c)
    return answer_with(question, chunks)
```

### Khi nào dùng

- Câu hỏi ngắn, mơ hồ, nhiều cách hiểu.
- Người dùng dùng từ khác với từ trong tài liệu (người dùng nói "app lag", tài liệu viết "tối ưu hiệu năng").

### Đánh đổi

- Thêm một lượt gọi LLM ở đầu, và số lượt tìm tăng theo số phiên bản.
- Gộp nhiều kết quả làm prompt dài hơn, nên cần giới hạn tổng số đoạn sau khi gộp.
- Nếu LLM viết lại lệch ý, bạn sẽ kéo về tài liệu không liên quan. Nên giữ câu hỏi gốc trong danh sách tìm kiếm.

---

## 3. Hybrid Search RAG: nghĩa cộng từ khóa

<img data-zoomable src="/blogs/rag-03-hybrid-search.png" alt="Sơ đồ Hybrid Search RAG: tìm vector và BM25 song song, trộn bằng RRF" />

### Vấn đề nó giải quyết

Tìm theo vector giỏi bắt **ý nghĩa** nhưng kém với **chuỗi chính xác**: mã lỗi, tên hàm, mã sản phẩm, số hiệu điều luật. Với vector, "HTTP 429" và "HTTP 500" nằm rất gần nhau vì cùng là lỗi HTTP. Tìm theo từ khóa (BM25) thì ngược lại: bắt đúng chuỗi "429" nhưng không hiểu "app chạy chậm" và "tối ưu hiệu năng" là cùng chủ đề.

### Cách hoạt động

Chạy song song hai kiểu tìm, rồi trộn hai danh sách xếp hạng bằng **Reciprocal Rank Fusion (RRF)**. RRF không quan tâm điểm số gốc của mỗi bên (vốn khác thang đo), chỉ dùng **thứ hạng**:

```text
RRF(d) = Σ  1 / (k + rank_i(d))
         i
```

Trong đó `rank_i(d)` là thứ hạng của tài liệu `d` trong danh sách thứ `i`, và `k` là hằng số làm mượt, thường đặt 60. Tài liệu đứng cao ở cả hai danh sách sẽ lên đầu.

```python
def rrf(ranked_lists: list[list[str]], k: int = 60) -> list[str]:
    scores: dict[str, float] = {}
    for ranked in ranked_lists:
        for rank, doc_id in enumerate(ranked, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores, key=scores.get, reverse=True)

def hybrid_search(question: str, k: int = 5) -> list[str]:
    by_vector = vector_db.search(embed(question), top_k=50)
    by_keyword = bm25_index.search(question, top_k=50)
    return rrf([[c.id for c in by_vector], [c.id for c in by_keyword]])[:k]
```

### Ví dụ

Câu hỏi "sửa lỗi HTTP 429":

- Tìm vector trả về "Lỗi mạng thường gặp", "Retry khi timeout": đúng chủ đề nhưng không đúng lỗi.
- BM25 trả về "Xử lý HTTP 429", "Giới hạn tần suất API": đúng thứ cần.
- Sau RRF, tài liệu về rate limit lên đầu.

### Khi nào dùng

Gần như luôn nên dùng, đặc biệt với tài liệu kỹ thuật, pháp lý, y khoa, catalog sản phẩm. Nhiều vector database hiện nay đã hỗ trợ hybrid search sẵn.

### Đánh đổi

Phải duy trì thêm một chỉ mục từ khóa và tinh chỉnh cách trộn. Chi phí thấp so với lợi ích, nên đây thường là **nâng cấp đầu tiên** đáng làm sau Naive RAG.

> [!TIP]
> Đi cùng Hybrid Search nên có thêm bước **rerank**: lấy khoảng 20 đến 50 kết quả sau RRF, cho một model cross-encoder chấm lại từng cặp (câu hỏi, đoạn văn), rồi chỉ giữ top 5. Cross-encoder đọc câu hỏi và đoạn văn cùng lúc nên chấm chính xác hơn nhiều so với so khoảng cách vector. Bộ slide gốc không nhắc đến bước này, nhưng trong thực tế đây thường là cải tiến rẻ và hiệu quả nhất.

---

## 4. Self-RAG: mô hình tự kiểm tra

<img data-zoomable src="/blogs/rag-04-self-rag.png" alt="Sơ đồ Self-RAG: quyết định có cần tìm, chấm đoạn tìm được và tự chấm câu trả lời" />

### Vấn đề nó giải quyết

Naive RAG luôn tìm, kể cả khi không cần ("viết lời chúc sinh nhật"), và luôn tin tài liệu, kể cả khi tài liệu không liên quan. Nó cũng không kiểm tra câu trả lời có thật sự dựa trên nguồn hay model tự bịa thêm.

### Cách hoạt động

Self-RAG (bài báo của Asai và cộng sự, 2023) cho mô hình **tự phản tư** ở ba chỗ:

1. **Có cần tìm không?** Câu hỏi kiến thức chung hoặc sáng tạo thì trả lời luôn.
2. **Đoạn tìm được có liên quan không?** Bỏ những đoạn không liên quan.
3. **Câu trả lời có căn cứ và hữu ích không?** Nếu không, tìm lại hoặc viết lại.

Trong bài báo gốc, mô hình được huấn luyện để sinh ra các "token phản tư" đặc biệt đánh dấu từng quyết định này ngay trong lúc sinh văn bản. Trong thực tế, nhiều đội làm bản "gần giống": dùng prompt để LLM tự chấm ở từng bước.

```python
def self_rag(question: str, max_rounds: int = 2) -> str:
    if not needs_retrieval(question):          # LLM trả lời có/không
        return llm(question)
    query = question
    for _ in range(max_rounds):
        chunks = [c for c in hybrid_search(query) if is_relevant(question, c)]
        draft = answer_with(question, chunks)
        if is_grounded(draft, chunks) and is_useful(question, draft):
            return draft
        query = rewrite_query(question, draft)   # thử cách hỏi khác
    return draft  # hết lượt: trả bản tốt nhất, kèm cảnh báo nếu cần
```

### Khi nào dùng

- Hệ thống nhận lẫn câu hỏi cần tra cứu và câu hỏi thông thường.
- Lĩnh vực mà trả lời không có căn cứ là rủi ro lớn (y tế, pháp lý, tài chính).

### Đánh đổi

- Bớt được những lần tìm thừa và bắt được câu trả lời bịa.
- Bản đúng nghĩa cần huấn luyện mô hình riêng. Bản dùng prompt dễ làm hơn nhưng mỗi bước chấm là một lượt gọi LLM, và LLM chấm chính nó không phải lúc nào cũng đáng tin.
- Nhớ đặt giới hạn số vòng lặp để không chạy mãi.

---

## 5. Corrective RAG: chấm tài liệu trước khi dùng

<img data-zoomable src="/blogs/rag-05-corrective-rag.png" alt="Sơ đồ Corrective RAG: bộ chấm chia tài liệu thành Đúng, Chưa chắc, Sai" />

### Vấn đề nó giải quyết

Kho dữ liệu nội bộ không bao giờ hoàn hảo: có tài liệu lỗi thời, có chủ đề chưa ai viết. Naive RAG vẫn lấy top-k dù top-k toàn rác.

### Cách hoạt động

Corrective RAG, hay CRAG (bài báo của Yan và cộng sự, 2024), thêm một **bộ chấm tài liệu** (retrieval evaluator) nhẹ ngay sau bước tìm. Bộ chấm cho điểm độ liên quan và chia ba trường hợp:

| Kết quả chấm | Hành động |
| --- | --- |
| **Đúng** | Giữ tài liệu, lọc lấy phần liên quan (bỏ câu thừa trong mỗi đoạn) |
| **Chưa chắc** | Vừa lọc tài liệu có sẵn, vừa tìm thêm trên web, rồi ghép cả hai |
| **Sai** | Bỏ tài liệu đi, tìm trên web thay thế |

```python
def corrective_rag(question: str) -> str:
    chunks = hybrid_search(question)
    score = grade_documents(question, chunks)   # 0..1
    if score > 0.7:
        context = refine(question, chunks)
    elif score > 0.3:
        context = refine(question, chunks) + web_search(question)
    else:
        context = web_search(question)
    return answer_with(question, context)
```

Ngưỡng 0.7 và 0.3 ở trên chỉ là ví dụ, bạn cần chỉnh theo bộ câu hỏi kiểm thử của mình.

### Ví dụ

Người dùng hỏi về bản phát hành phần mềm mới ra tuần trước. Kho nội bộ chỉ có tài liệu bản cũ, bộ chấm xếp vào "Sai", hệ thống chuyển sang tìm web để lấy ghi chú phát hành mới.

### Khi nào dùng

- Kho dữ liệu chất lượng không đều, hay lỗi thời, hoặc không phủ hết câu hỏi.
- Sản phẩm mà câu trả lời "không biết" tốt hơn câu trả lời sai.

### Đánh đổi

- Thêm một bước chấm và có thể thêm một lượt tìm web, nên chậm hơn.
- Mở ra web nghĩa là phải kiểm soát nguồn bên ngoài: chỉ cho phép một số domain tin cậy, và không để nội dung web ghi đè hướng dẫn hệ thống.
- Nếu không được tìm web (dữ liệu nội bộ, yêu cầu bảo mật), nhánh "Sai" có thể đơn giản là trả lời "không tìm thấy thông tin" thay vì đoán.

---

## 6. GraphRAG: đi theo quan hệ

<img data-zoomable src="/blogs/rag-06-graphrag.png" alt="Sơ đồ GraphRAG: đồ thị tri thức và cách đi theo cạnh để trả lời" />

### Vấn đề nó giải quyết

Một số câu hỏi không nằm trong bất kỳ đoạn văn nào, mà nằm trong **quan hệ giữa các đoạn**. Tài liệu này nói "công ty A mua công ty B", tài liệu khác nói "nhóm nghiên cứu của B bảo trì sản phẩm X". Hỏi "A liên quan gì đến X?" thì tìm vector khó ra, vì không đoạn nào nhắc cả A lẫn X.

### Cách hoạt động

1. **Offline:** dùng LLM đọc từng đoạn và rút ra **thực thể** (người, công ty, sản phẩm, khái niệm) cùng **quan hệ** giữa chúng, ghép thành đồ thị tri thức.
2. **Online:** tìm các thực thể nhắc trong câu hỏi, đi theo các cạnh của đồ thị vài bước để gom ngữ cảnh, rồi đưa đường đi đó (cùng các đoạn văn gốc) cho LLM.

Bản GraphRAG của Microsoft (2024) còn làm thêm một bước: chia đồ thị thành các **cụm** (community) bằng thuật toán phân cụm, rồi cho LLM viết sẵn bản tóm tắt cho từng cụm. Nhờ vậy nó trả lời được cả câu hỏi **tổng quát** như "các chủ đề chính trong bộ tài liệu này là gì?", loại câu hỏi mà tìm top-k đoạn văn gần như không làm được.

```python
def graph_rag(question: str, hops: int = 2) -> str:
    entities = extract_entities(question)            # ["Công ty A", "Sản phẩm X"]
    subgraph = graph.expand(entities, depth=hops)    # các node + cạnh lân cận
    paths = subgraph.paths_between(*entities)        # A -mua-> B -có-> nhóm -bảo trì-> X
    context = describe(paths) + source_chunks(paths)
    return answer_with(question, context)
```

### Khi nào dùng

- Dữ liệu liên kết chặt: hồ sơ công ty, nghiên cứu khoa học, điều tra, kho tri thức nội bộ.
- Câu hỏi về quan hệ ("ai làm việc với ai", "cái gì phụ thuộc cái gì") hoặc câu hỏi tổng quát trên cả kho.

### Đánh đổi

- Trả lời tốt câu hỏi nhiều quan hệ mà tìm vector bỏ sót.
- Dựng đồ thị tốn rất nhiều lượt gọi LLM, vì phải đọc toàn bộ kho tài liệu.
- Giữ đồ thị cập nhật khi tài liệu thay đổi là việc khó. Rút thực thể cũng có lỗi: cùng một công ty có thể bị tách thành hai node vì viết tên khác nhau.

---

## 7. Agentic RAG: để agent tự lập kế hoạch

<img data-zoomable src="/blogs/rag-07-agentic-rag.png" alt="Sơ đồ Agentic RAG: agent chọn công cụ, kiểm tra bằng chứng và lặp lại" />

### Vấn đề nó giải quyết

Các kiến trúc trên đều có luồng cố định. Nhưng câu hỏi thật thì đa dạng: câu cần số liệu trong database, câu cần tài liệu, câu cần tin tức mới. Không có một luồng nào hợp tất cả.

### Cách hoạt động

Thay vì luồng cố định, một **agent** (LLM có khả năng gọi công cụ) nhận câu hỏi và tự quyết định:

1. Lên kế hoạch: cần những thông tin gì.
2. Chọn công cụ: tìm vector, tìm từ khóa, truy vấn SQL, gọi API, tìm web.
3. Sau mỗi bước, xem bằng chứng đã đủ chưa. Chưa đủ thì tìm tiếp, đủ rồi mới trả lời.

```python
TOOLS = {
    "search_docs": hybrid_search,
    "query_sql": run_readonly_sql,
    "search_web": web_search,
}

def agentic_rag(question: str, max_steps: int = 6) -> str:
    notes = []
    for _ in range(max_steps):
        step = llm_decide(question, notes, tools=list(TOOLS))  # chọn tool + tham số, hoặc "answer"
        if step.action == "answer":
            return step.text
        notes.append((step.action, TOOLS[step.action](**step.args)))
    return llm_final_answer(question, notes)  # hết bước: trả lời với những gì đã có
```

### Ví dụ

"So sánh doanh số sản phẩm A quý này với phản hồi của khách hàng về nó." Agent truy vấn SQL để lấy doanh số, tìm trong các ticket hỗ trợ để lấy phản hồi, rồi tổng hợp.

### Khi nào dùng

- Dữ liệu nằm ở nhiều nguồn khác loại (văn bản, bảng, API, web).
- Câu hỏi đa dạng, không đoán trước được luồng.
- Người dùng chấp nhận chờ lâu hơn để có câu trả lời đầy đủ.

### Đánh đổi

- Linh hoạt nhất trong 8 kiến trúc, nhưng cũng tốn kém, chậm và khó vận hành nhất.
- Số bước không cố định nên khó đoán chi phí và độ trễ. Luôn đặt giới hạn số bước và ngân sách token.
- Khó gỡ lỗi khi agent đi sai hướng. Cần log đầy đủ từng bước (công cụ nào, tham số gì, kết quả gì).
- Công cụ phải an toàn: SQL chỉ đọc, giới hạn domain web, không để agent ghi dữ liệu.

---

## 8. Multi-Hop RAG: tìm qua nhiều bước nối tiếp

<img data-zoomable src="/blogs/rag-08-multi-hop-rag.png" alt="Sơ đồ Multi-Hop RAG: Python ra đời ở Hà Lan, thủ đô Hà Lan là Amsterdam" />

### Vấn đề nó giải quyết

"Thủ đô của đất nước nơi Python ra đời là gì?" Không tài liệu nào chứa sẵn câu trả lời. Bạn phải biết Python ra đời ở Hà Lan trước, rồi mới hỏi được thủ đô Hà Lan.

### Cách hoạt động

1. Tách câu hỏi thành chuỗi câu hỏi nhỏ.
2. Trả lời câu hỏi nhỏ đầu tiên bằng một lần tìm.
3. Dùng kết quả đó để đặt câu hỏi nhỏ tiếp theo.
4. Lặp lại đến khi đủ thông tin trả lời câu hỏi gốc.

```python
def multi_hop_rag(question: str, max_hops: int = 3) -> str:
    facts = []
    for _ in range(max_hops):
        sub_q = next_sub_question(question, facts)   # None nếu đã đủ
        if sub_q is None:
            break
        chunks = hybrid_search(sub_q)
        facts.append((sub_q, answer_with(sub_q, chunks)))
    return answer_with(question, facts)
```

Với ví dụ trên: Hop 1 hỏi "Python ra đời ở nước nào?" và được "Hà Lan". Hop 2 hỏi "Thủ đô Hà Lan là gì?" và được "Amsterdam".

### Khác gì GraphRAG và Agentic RAG?

- **So với GraphRAG:** Multi-Hop nối các bước lúc truy vấn, không cần dựng đồ thị trước.
- **So với Agentic RAG:** chuỗi bước đi theo một hướng và thường chỉ dùng một kiểu tìm, không tự chọn công cụ. Có thể xem Multi-Hop là một trường hợp đơn giản, dễ kiểm soát hơn của Agentic.

### Khi nào dùng

Câu hỏi phải nối nhiều sự kiện nằm ở các tài liệu khác nhau, đặc biệt câu hỏi so sánh hoặc câu hỏi có chuỗi quan hệ.

### Đánh đổi

- Trả lời được những câu mà một lần tìm không làm nổi.
- **Lỗi lan truyền:** bước đầu sai thì mọi bước sau sai theo. Nên kiểm tra kết quả từng bước (kết hợp ý tưởng của Self-RAG hoặc Corrective RAG) trước khi đi tiếp.
- Mỗi bước thêm độ trễ và chi phí.

---

## Bảng so sánh

| Kiến trúc | Sửa điểm yếu nào | Hợp nhất khi | Chi phí và độ trễ | Độ khó |
| --- | --- | --- | --- | --- |
| Naive RAG | (bản nền) | Kho nhỏ, sạch, câu hỏi trực tiếp | Thấp | Dễ |
| Multi-Query RAG | Tìm thiếu | Câu hỏi mơ hồ | Trung bình | Dễ |
| Hybrid Search RAG | Tìm thiếu | Tài liệu kỹ thuật nhiều từ khóa | Thấp | Dễ |
| Self-RAG | Tài liệu kém | Cần câu trả lời bám nguồn | Trung bình | Khó nếu huấn luyện mô hình riêng |
| Corrective RAG | Tài liệu kém | Kho chất lượng không đều | Trung bình đến cao | Trung bình |
| GraphRAG | Câu hỏi nhiều quan hệ | Dữ liệu liên kết chặt | Cao lúc dựng đồ thị | Khó |
| Agentic RAG | Câu hỏi nhiều bước, nhiều nguồn | Dữ liệu ở nhiều nguồn khác loại | Cao | Khó nhất |
| Multi-Hop RAG | Câu hỏi nhiều bước | Nối sự kiện qua nhiều tài liệu | Trung bình đến cao | Trung bình |

---

## Nên chọn thế nào, bắt đầu từ đâu

<img data-zoomable src="/blogs/rag-09-chon-kien-truc.png" alt="Sơ đồ chọn kiến trúc RAG theo kiểu lỗi" />

8 kiến trúc này **không loại trừ nhau**. Hệ thống thật thường ghép vài cái lại. Thứ tự mình gợi ý:

### Bước 1: Naive RAG và một bộ câu hỏi kiểm thử

Chuẩn bị khoảng 50 đến 100 câu hỏi thật (lấy từ log, từ đội hỗ trợ, từ người dùng thử), kèm câu trả lời đúng hoặc tài liệu đúng. Đo ít nhất hai thứ:

- **Tìm có đúng không:** tài liệu đúng có nằm trong top-k không (recall@k).
- **Trả lời có đúng không:** câu trả lời có khớp đáp án và có dựa trên tài liệu không.

Không đo thì không biết nâng cấp nào có tác dụng.

### Bước 2: Hybrid Search và rerank

Đây là cặp nâng cấp rẻ nhất mà hiệu quả nhất. Làm xong thì đo lại.

### Bước 3: Xem lỗi còn lại rơi vào nhóm nào

Đọc từng câu trả lời sai và xếp vào nhóm:

- Tìm thiếu vì câu hỏi mơ hồ: thêm **Multi-Query**.
- Tài liệu tìm được kém hoặc lỗi thời: thêm **Corrective RAG**, hoặc cho LLM tự chấm theo kiểu **Self-RAG**.
- Câu hỏi phải nối nhiều sự kiện: thêm **Multi-Hop**. Nếu dữ liệu có nhiều quan hệ ổn định, cân nhắc **GraphRAG**.
- Dữ liệu ở nhiều nguồn khác loại: chuyển sang **Agentic RAG**.

### Bước 4: Chỉ dùng phần phức tạp ở chỗ cần

Một bước phân loại câu hỏi ở đầu (router) có thể đưa câu đơn giản qua đường Hybrid rẻ và nhanh, còn câu khó mới chuyển sang Agentic. Phần lớn câu hỏi trong thực tế là câu đơn giản, nên cách này giữ được chi phí trung bình thấp.

---

## Kết luận

Không có kiến trúc RAG nào tốt nhất cho mọi trường hợp. Mỗi kiến trúc mua thêm độ chính xác bằng chi phí, độ trễ và độ phức tạp vận hành. Cách làm bền vững là bắt đầu đơn giản, đo kỹ, tìm đúng kiểu lỗi, rồi chỉ thêm kiến trúc sửa đúng kiểu lỗi đó.

Nếu chỉ nhớ một điều từ bài này: **trước khi thêm agent, hãy thêm bộ câu hỏi kiểm thử.**

---

## Tham khảo

- Bộ slide về 8 kiến trúc RAG của [AI Engineering trên X](https://x.com/AIEngineering_/status/2131646193847636434), nguồn cảm hứng cho cách chia trong bài.
- Asai và cộng sự, _Self-RAG: Learning to Retrieve, Generate, and Critique through Self-Reflection_ (2023).
- Yan và cộng sự, _Corrective Retrieval Augmented Generation_ (2024).
- Edge và cộng sự (Microsoft), _From Local to Global: A Graph RAG Approach to Query-Focused Summarization_ (2024).
- Cormack và cộng sự, _Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods_ (2009).
