# Модель данных

Источник истины — `supabase/migrations`. Здесь — смысл и связи.

```
auth.users ─ profiles
   ├── works ─┬─ work_titles          другие названия
   │          ├─ work_external_ids    связь с каталогом
   │          ├─ work_genres ─ genres
   │          ├─ work_people          создатели, актёры, персонажи
   │          ├─ work_ratings         внешние оценки
   │          ├─ soundtrack_links
   │          └─ user_library (1:1)   статус, оценка, заметка
   │                 └── collection_items ─┐
   ├── collections ────────────────────────┘
   ├── shared_title_members ─ shared_titles   кого позвали на произведение
   └── shared_collection_members ─ shared_collections   кого позвали на коллекцию
```

У каждой строки библиотеки есть владелец (`owner_id` или `user_id`), и он входит во внешний ключ. Поэтому произведение одного человека нельзя положить в коллекцию другого даже запросом мимо приложения.

## Таблицы

| Таблица | Что важно |
|---|---|
| `works` | Сведения о произведении. `locked_fields` — поля, исправленные человеком; `search_text` заполняет триггер |
| `work_external_ids` | `unique (owner_id, provider, external_id)` — один объект каталога нельзя добавить дважды |
| `genres` | У каждого пользователя свои; повторы ловятся по `normalized_name` |
| `work_people` | Роль и, для актёров, `character_name` |
| `work_ratings` | `kind`: `critics` или `audience`; балл хранится в исходной шкале вместе с `scale_max` и `vote_count` |
| `soundtrack_links` | Только ссылки. Аудио приложение не хранит |
| `user_library` | `personal_rating` от 1 до 10 с шагом 0,5 или `null`; `notes` до 20 000 знаков |
| `profiles` | Имя и `color` — цвет для друзей |
| `shared_titles`, `shared_title_members`, `shared_title_invites` | Код ссылки; участники и своя карточка каждого; приглашения без ответа. Браузеру недоступны, только через функции. Запись без участников удаляется триггером |
| `shared_collections`, `shared_collection_members`, `shared_collection_titles`, `shared_collection_invites` | То же для коллекции: код ссылки; участники и своя коллекция каждого; на какие `shared_titles` зовут; приглашения. `seen_at` — когда человек отвечал: предлагается только добавленное позже |
| `collections` | `manual` или `smart`; `rules` есть только у умных |
| `collection_items` | Ключ `(collection_id, work_id)` исключает повторы; `position` — свой порядок. Для умных запрещено триггером |
| `media_types`, `library_statuses` | Справочники, доступны только для чтения |
| `provider_cache`, `api_usage` | Кэш каталогов и счётчик лимита. Браузеру недоступны |

Нормализация текста (`normalize_text`): нижний регистр, `ё` → `е`, пунктуация → пробел. Одинаково для поиска, жанров и поиска похожих.

## Правила умной коллекции

```json
{
  "match": "all",
  "conditions": [
    { "field": "genre", "op": "in", "value": ["фантастика"] },
    { "field": "personal_rating", "op": "gte", "value": 9 }
  ]
}
```

`match`: `all` (И) или `any` (ИЛИ). Условий от 1 до 20.

| Поле | Операторы | Значение |
|---|---|---|
| `media_type`, `status`, `genre` | `in`, `not_in` | список строк |
| `personal_rating`, `release_year` | `eq`, `gt`, `gte`, `lt`, `lte`, `is_empty`, `is_not_empty` | число |
| `added_at` | `within_days`, `older_than_days` | дни |
| `title` | `contains`, `not_contains` | текст |

Состав не хранится, а вычисляется при каждом открытии.

## Функции для приложения

| Чтение | Запись |
|---|---|
| `search_library` — фильтры, правила, сортировка, страницы | `save_work` — создать со всеми связями |
| `library_facets` — жанры и годы для фильтров | `update_work` — правка человеком, закрепляет поля |
| `get_work`, `list_collections`, `library_stats` | `apply_metadata` — обновить из источника или перепривязать |
| `find_similar` — похожее при ручном вводе | `add_to_collection`, `set_collection_order` |
| `export_library` — вся библиотека в JSON | `delete_library_data`, `delete_own_account` |

Они, кроме `delete_own_account`, выполняются с правами пользователя, то есть под RLS. `delete_own_account` работает с повышенными правами и удаляет только `auth.uid()`.

Функции для друзей, кроме `join_title`, `join_collection` и тех, что читают состав своей коллекции, тоже работают с повышенными правами, потому что читают чужое. Каждая проверяет, что вы на одном произведении, и отдаёт перечисленные поля. Список и правила — в [FRIENDS.md](FRIENDS.md#3-устройство).

## Удаление

- Произведение → его названия, люди, оценки, саундтреки, личная запись, места в коллекциях и место среди друзей.
- Коллекция → только её состав и место в общей коллекции. Произведения остаются, общие — общими.
- Аккаунт → всё перечисленное и места среди друзей.
