// API Functions

async function fetchBooks(query, limit = 20) {
    try {
        const response = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}`);
        const data = await response.json();
        return data.docs.map(book => ({
            title: book.title,
            author: book.author_name ? book.author_name.join(', ') : 'Unknown',
            key: book.key,
            cover_i: book.cover_i
        }));
    } catch (error) {
        console.error('Error fetching books:', error);
        return [];
    }
}

// DOM Elements
const booksGrid = document.getElementById('booksGrid');
const favoritesBtn = document.getElementById('favoritesBtn');
const loginBtn = document.querySelector('.btn-login');
const registerBtn = document.querySelector('.btn-register');

function renderBooks(books) {
    booksGrid.innerHTML = books.map(book => {
        const coverUrl = book.cover_i ? `https://covers.openlibrary.org/b/id/${book.cover_i}-M.jpg` : '';
        const coverContent = coverUrl ? `<img src="${coverUrl}" alt="Cover of ${book.title}" class="book-cover-img">` : `<div class="book-cover">${book.title.charAt(0).toUpperCase()}</div>`;
        return `
            <div class="book-card">
                ${coverContent}
                <div class="book-title">${book.title}</div>
                <div class="book-author">${book.author}</div>
            </div>
        `;
    }).join('');
}

function getQueryFromCategory(category) {
    const categoryQueries = {
        'trending': 'trending',
        'love': 'love',
        'recent': 'recent',
        'romance': 'romance',
        'kids': 'children',
        'thrillers': 'thriller',
        'textbooks': 'textbook',
        'science': 'science',
        'biography': 'biography',
        'health': 'health',
        'history': 'history',
        'math': 'mathematics',
        'arts': 'arts'
    };
    return categoryQueries[category] || 'popular';
}

async function loadBooksForCategory(category) {
    const query = getQueryFromCategory(category);
    const books = await fetchBooks(query);
    renderBooks(books);
}

// Event Listeners
document.addEventListener('DOMContentLoaded', function() {
    // Mobile Navigation Toggle
    const navToggle = document.querySelector('.nav-toggle');
    const navMenu = document.querySelector('.nav-menu');

    navToggle.addEventListener('click', function() {
        navMenu.classList.toggle('active');
        navToggle.classList.toggle('active');
    });

    // Close mobile menu when clicking on a link
    document.querySelectorAll('.nav-menu a').forEach(link => {
        link.addEventListener('click', () => {
            navMenu.classList.remove('active');
            navToggle.classList.remove('active');
        });
    });

    // Smooth scrolling for navigation links
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const target = document.querySelector(this.getAttribute('href'));
            if (target) {
                target.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });
            }
        });
    });

    // Category selection
    document.querySelectorAll('.category-card').forEach(card => {
        card.addEventListener('click', () => {
            // Remove active class from all cards
            document.querySelectorAll('.category-card').forEach(c => c.classList.remove('active'));

            // Add active class to clicked card
            card.classList.add('active');

            // Load books for the selected category
            const category = card.getAttribute('data-category');
            loadBooksForCategory(category);
        });
    });

    // Load default category on initial load
    loadBooksForCategory('trending');

    // Set default active category
    const defaultCategory = document.querySelector('.category-card[data-category="trending"]');
    if (defaultCategory) {
        defaultCategory.classList.add('active');
    }

    // Button event listeners
    favoritesBtn.addEventListener('click', () => {
        alert('Favorites feature coming soon!');
    });

    loginBtn.addEventListener('click', () => {
        alert('Login feature coming soon!');
    });

    registerBtn.addEventListener('click', () => {
        alert('Register feature coming soon!');
    });
});

// Add mobile menu styles
const style = document.createElement('style');
style.textContent = `
    .nav-menu.active {
        display: flex;
        flex-direction: column;
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        background: rgba(255, 255, 255, 0.98);
        backdrop-filter: blur(10px);
        box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
        padding: 1rem;
        gap: 1rem;
    }

    .nav-toggle.active span:nth-child(1) {
        transform: rotate(45deg) translate(5px, 5px);
    }

    .nav-toggle.active span:nth-child(2) {
        opacity: 0;
    }

    .nav-toggle.active span:nth-child(3) {
        transform: rotate(-45deg) translate(7px, -6px);
    }

    @media (max-width: 768px) {
        .nav-menu {
            display: none;
        }
    }
`;
document.head.appendChild(style);
