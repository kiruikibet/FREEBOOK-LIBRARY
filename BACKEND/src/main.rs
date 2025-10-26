use std::collections::HashMap;
use std::sync::Mutex;
use serde::{Deserialize, Serialize};
use warp::Filter;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct User {
    id: u64,
    username: String,
    email: String,
    password: String, // In production, this should be hashed
    favorite_books: Vec<String>,
    created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LoginRequest {
    username: String,
    password: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct RegisterRequest {
    username: String,
    email: String,
    password: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AuthResponse {
    success: bool,
    message: String,
    user: Option<User>,
    token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SearchResponse {
    success: bool,
    books: Vec<Book>,
    total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Book {
    title: String,
    author: String,
    key: String,
    cover_i: Option<i32>,
}

type Database = Mutex<HashMap<String, User>>;
type BookDatabase = Mutex<Vec<Book>>;

async fn fetch_books_from_open_library(query: &str, limit: usize, offset: usize) -> Result<Vec<Book>, Box<dyn std::error::Error>> {
    let url = format!(
        "https://openlibrary.org/search.json?q={}&limit={}&offset={}",
        urlencoding::encode(query),
        limit,
        offset
    );

    let response = reqwest::get(&url).await?;
    let data: serde_json::Value = response.json().await?;

    let books = data["docs"]
        .as_array()
        .unwrap_or(&vec![])
        .iter()
        .filter_map(|book| {
            let title = book["title"].as_str()?.to_string();
            let author = book["author_name"]
                .as_array()
                .and_then(|a| a.get(0))
                .and_then(|name| name.as_str())
                .unwrap_or("Unknown")
                .to_string();
            let key = book["key"].as_str()?.to_string();
            let cover_i = book["cover_i"].as_i64().map(|i| i as i32);

            Some(Book {
                title,
                author,
                key,
                cover_i,
            })
        })
        .take(limit)
        .collect();

    Ok(books)
}

fn main() {
    let db: Database = Mutex::new(HashMap::new());
    let book_db: BookDatabase = Mutex::new(Vec::new());

    // CORS configuration
    let cors = warp::cors()
        .allow_any_origin()
        .allow_headers(vec!["content-type", "authorization"])
        .allow_methods(vec!["GET", "POST", "PUT", "DELETE", "OPTIONS"]);

    // Register endpoint
    let register = warp::path("register")
        .and(warp::post())
        .and(warp::body::json())
        .and(with_db(db.clone()))
        .and_then(register_handler);

    // Login endpoint
    let login = warp::path("login")
        .and(warp::post())
        .and(warp::body::json())
        .and(with_db(db.clone()))
        .and_then(login_handler);

    // Search books endpoint
    let search_books = warp::path("search")
        .and(warp::get())
        .and(warp::query::<std::collections::HashMap<String, String>>())
        .and_then(search_handler);

    // Get user favorites endpoint
    let get_favorites = warp::path("favorites")
        .and(warp::get())
        .and(warp::header::<String>("authorization"))
        .and(with_db(db.clone()))
        .and_then(get_favorites_handler);

    // Add to favorites endpoint
    let add_favorite = warp::path("favorites")
        .and(warp::post())
        .and(warp::body::json())
        .and(warp::header::<String>("authorization"))
        .and(with_db(db.clone()))
        .and_then(add_favorite_handler);

    // Remove from favorites endpoint
    let remove_favorite = warp::path("favorites")
        .and(warp::delete())
        .and(warp::body::json())
        .and(warp::header::<String>("authorization"))
        .and(with_db(db.clone()))
        .and_then(remove_favorite_handler);

    // Get user profile endpoint
    let profile = warp::path("profile")
        .and(warp::get())
        .and(warp::header::<String>("authorization"))
        .and(with_db(db.clone()))
        .and_then(profile_handler);

    // Logout endpoint
    let logout = warp::path("logout")
        .and(warp::post())
        .and_then(logout_handler);

    let routes = register
        .or(login)
        .or(search_books)
        .or(get_favorites)
        .or(add_favorite)
        .or(remove_favorite)
        .or(profile)
        .or(logout)
        .with(cors)
        .with(warp::log("backend"));

    println!("🚀 Backend server starting on http://localhost:3030");
    println!("📚 Available endpoints:");
    println!("   POST /register - Register new user");
    println!("   POST /login - Login user");
    println!("   GET /search?q=<query>&limit=<limit>&offset=<offset> - Search books");
    println!("   GET /favorites - Get user favorites");
    println!("   POST /favorites - Add book to favorites");
    println!("   DELETE /favorites - Remove book from favorites");
    println!("   GET /profile - Get user profile");
    println!("   POST /logout - Logout user");

    warp::serve(routes).run(([127, 0, 0, 1], 3030));
}

fn with_db(db: Database) -> impl Filter<Extract = (Database,), Error = std::convert::Infallible> + Clone {
    warp::any().map(move || db.clone())
}

async fn register_handler(
    request: RegisterRequest,
    db: Database,
) -> Result<impl warp::Reply, warp::Rejection> {
    let mut users = db.lock().unwrap();

    // Check if user already exists
    if users.contains_key(&request.username) {
        return Ok(warp::reply::json(&AuthResponse {
            success: false,
            message: "Username already exists".to_string(),
            user: None,
            token: None,
        }));
    }

    let user = User {
        id: users.len() as u64 + 1,
        username: request.username.clone(),
        email: request.email,
        password: request.password, // In production, hash this!
        favorite_books: Vec::new(),
        created_at: chrono::Utc::now().to_rfc3339(),
    };

    users.insert(request.username, user.clone());

    Ok(warp::reply::json(&AuthResponse {
        success: true,
        message: "User registered successfully".to_string(),
        user: Some(user),
        token: Some(format!("token_{}", request.username)), // Simple token for demo
    }))
}

async fn login_handler(
    request: LoginRequest,
    db: Database,
) -> Result<impl warp::Reply, warp::Rejection> {
    let users = db.lock().unwrap();

    match users.get(&request.username) {
        Some(user) if user.password == request.password => {
            Ok(warp::reply::json(&AuthResponse {
                success: true,
                message: "Login successful".to_string(),
                user: Some(user.clone()),
                token: Some(format!("token_{}", request.username)),
            }))
        }
        _ => Ok(warp::reply::json(&AuthResponse {
            success: false,
            message: "Invalid username or password".to_string(),
            user: None,
            token: None,
        })),
    }
}

async fn search_handler(
    query: std::collections::HashMap<String, String>,
) -> Result<impl warp::Reply, warp::Rejection> {
    let search_query = query.get("q").unwrap_or(&"popular".to_string()).clone();
    let limit = query
        .get("limit")
        .and_then(|l| l.parse().ok())
        .unwrap_or(20);
    let offset = query
        .get("offset")
        .and_then(|o| o.parse().ok())
        .unwrap_or(0);

    match fetch_books_from_open_library(&search_query, limit, offset).await {
        Ok(books) => Ok(warp::reply::json(&SearchResponse {
            success: true,
            books,
            total: books.len(),
        })),
        Err(_) => Ok(warp::reply::json(&SearchResponse {
            success: false,
            books: Vec::new(),
            total: 0,
        })),
    }
}

async fn get_favorites_handler(
    token: String,
    db: Database,
) -> Result<impl warp::Reply, warp::Rejection> {
    let users = db.lock().unwrap();
    let username = token.strip_prefix("token_").unwrap_or("");

    match users.get(username) {
        Some(user) => {
            // In a real app, you'd fetch full book details from Open Library
            Ok(warp::reply::json(&serde_json::json!({
                "success": true,
                "favorites": user.favorite_books,
                "user": user
            })))
        }
        None => Ok(warp::reply::json(&serde_json::json!({
            "success": false,
            "message": "User not found"
        }))),
    }
}

async fn add_favorite_handler(
    book_key: String,
    token: String,
    db: Database,
) -> Result<impl warp::Reply, warp::Rejection> {
    let mut users = db.lock().unwrap();
    let username = token.strip_prefix("token_").unwrap_or("");

    if let Some(user) = users.get_mut(username) {
        if !user.favorite_books.contains(&book_key) {
            user.favorite_books.push(book_key);
        }
        Ok(warp::reply::json(&serde_json::json!({
            "success": true,
            "message": "Book added to favorites"
        })))
    } else {
        Ok(warp::reply::json(&serde_json::json!({
            "success": false,
            "message": "User not found"
        })))
    }
}

async fn remove_favorite_handler(
    book_key: String,
    token: String,
    db: Database,
) -> Result<impl warp::Reply, warp::Rejection> {
    let mut users = db.lock().unwrap();
    let username = token.strip_prefix("token_").unwrap_or("");

    if let Some(user) = users.get_mut(username) {
        user.favorite_books.retain(|book| book != &book_key);
        Ok(warp::reply::json(&serde_json::json!({
            "success": true,
            "message": "Book removed from favorites"
        })))
    } else {
        Ok(warp::reply::json(&serde_json::json!({
            "success": false,
            "message": "User not found"
        })))
    }
}

async fn profile_handler(
    token: String,
    db: Database,
) -> Result<impl warp::Reply, warp::Rejection> {
    let users = db.lock().unwrap();
    let username = token.strip_prefix("token_").unwrap_or("");

    match users.get(username) {
        Some(user) => Ok(warp::reply::json(&serde_json::json!({
            "success": true,
            "user": user
        }))),
        None => Ok(warp::reply::json(&serde_json::json!({
            "success": false,
            "message": "User not found"
        }))),
    }
}

async fn logout_handler() -> Result<impl warp::Reply, warp::Rejection> {
    Ok(warp::reply::json(&serde_json::json!({
        "success": true,
        "message": "Logged out successfully"
    })))
}
