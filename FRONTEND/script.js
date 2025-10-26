// API Functions

async function fetchBooks(query, limit = 60, offset = 0) {
    try {
        const response = await fetch(`http://localhost:3030/search?q=${encodeURIComponent(query)}&limit=${limit}&offset=${offset}`);
        const data = await response.json();

        if (data.success) {
            return data.books.map(book => ({
                title: book.title,
                author: book.author,
                key: book.key,
                cover_i: book.cover_i,
                hasDirectAccess: book.hasDirectAccess,
                readUrl: book.readUrl
            }));
        } else {
            // Fallback to direct Open Library API if backend fails
            const fallbackResponse = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}&offset=${offset}`);
            const fallbackData = await fallbackResponse.json();
            return fallbackData.docs.map(book => ({
                title: book.title,
                author: book.author_name ? book.author_name.join(', ') : 'Unknown',
                key: book.key,
                cover_i: book.cover_i
            }));
        }
    } catch (error) {
        console.error('Error fetching books:', error);
        // Fallback to direct Open Library API
        try {
            const response = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}&offset=${offset}`);
            const data = await response.json();
            return data.docs.map(book => ({
                title: book.title,
                author: book.author_name ? book.author_name.join(', ') : 'Unknown',
                key: book.key,
                cover_i: book.cover_i
            }));
        } catch (fallbackError) {
            console.error('Fallback also failed:', fallbackError);
            return [];
        }
    }
}

// DOM Elements - with null checks
const booksGrid = document.getElementById('booksGrid');
const favoritesBtn = document.getElementById('favoritesBtn');
const accountBtn = document.getElementById('accountBtn');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const paginationPages = document.getElementById('paginationPages');
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');

// Debug: Check if elements exist
console.log('DOM Elements found:');
console.log('booksGrid:', booksGrid);
console.log('favoritesBtn:', favoritesBtn);
console.log('accountBtn:', accountBtn);
console.log('prevBtn:', prevBtn);
console.log('nextBtn:', nextBtn);
console.log('paginationPages:', paginationPages);
console.log('searchInput:', searchInput);
console.log('searchBtn:', searchBtn);

// Global variables for pagination
let currentCategory = 'trending';
let currentPage = 1;
let booksPerPage = 60;
let totalPages = 20; // More pages for more books
let isLoading = false;
let loadedBooks = []; // Store loaded books for reference

function renderBooks(books) {
    if (!booksGrid) {
        console.error('booksGrid element not found');
        return;
    }

    booksGrid.innerHTML = books.map(book => {
        const coverUrl = book.cover_i ? `https://covers.openlibrary.org/b/id/${book.cover_i}-M.jpg` : '';
        const coverContent = coverUrl ? `<img src="${coverUrl}" alt="Cover of ${book.title}" class="book-cover-img">` : `<div class="book-cover">${book.title.charAt(0).toUpperCase()}</div>`;
        return `
            <div class="book-card">
                ${coverContent}
                <div class="book-title">${book.title}</div>
                <div class="book-author">${book.author}</div>
                <div class="book-actions">
                    <button class="book-btn favorites-btn" data-book-key="${book.key}" title="Add to Favorites">
                        <i class="far fa-heart"></i>
                    </button>
                    <button class="book-btn read-btn" data-book-key="${book.key}" title="Read Book">
                        <i class="fas fa-book-open"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function getQueryFromCategory(category) {
    const categoryQueries = {
        'trending': 'fiction',
        'love': 'love',
        'recent': 'recent',
        'romance': 'romance',
        'kids': 'children',
        'thrillers': 'thriller',
        'textbooks': 'textbooks',
        'science': 'science',
        'biography': 'biography',
        'health': 'health',
        'history': 'history',
        'math': 'mathematics',
        'arts': 'arts'
    };
    return categoryQueries[category] || 'fiction';
}

async function fetchBooksByCategory(category, limit = 60, offset = 0) {
    try {
        // Use subject-specific endpoint for better results
        const subjectMap = {
            'trending': 'fiction',
            'love': 'love',
            'recent': 'recent',
            'romance': 'romance',
            'kids': 'children',
            'thrillers': 'thriller',
            'textbooks': 'textbooks',
            'science': 'science',
            'biography': 'biography',
            'health': 'health',
            'history': 'history',
            'math': 'mathematics',
            'arts': 'arts'
        };

        const subject = subjectMap[category] || 'fiction';

        const response = await fetch(`http://localhost:3030/subject/${encodeURIComponent(subject)}?limit=${limit}&offset=${offset}`);
        const data = await response.json();

        if (data.success) {
            return data.books.map(book => ({
                title: book.title,
                author: book.author,
                key: book.key,
                cover_i: book.cover_i,
                hasDirectAccess: true, // Subject books are pre-filtered
                readUrl: null // Will be fetched when reading
            }));
        } else {
            // Fallback to search
            const query = getQueryFromCategory(category);
            return await fetchBooks(query, limit, offset);
        }
    } catch (error) {
        console.error('Error fetching books by category:', error);
        // Fallback to search
        const query = getQueryFromCategory(category);
        return await fetchBooks(query, limit, offset);
    }
}

async function loadBooksForCategory(category, page = 1) {
    if (isLoading) return;
    isLoading = true;

    console.log(`Loading books for category: ${category}, page: ${page}`);

    const offset = (page - 1) * booksPerPage;
    const books = await fetchBooksByCategory(category, booksPerPage, offset);

    if (books.length === 0 && page > 1) {
        // If no books on a page > 1, go back to previous page
        currentPage = page - 1;
        isLoading = false;
        updatePagination();
        return;
    }

    loadedBooks = books;
    currentPage = page;
    renderBooks(loadedBooks);
    updatePagination();
    attachBookButtonListeners();
    isLoading = false;
}

function updatePagination() {
    // Only update if elements exist
    if (!paginationPages) {
        console.error('paginationPages element not found');
        return;
    }

    // Update prev/next buttons only if they exist
    if (prevBtn) {
        prevBtn.disabled = currentPage === 1;
    }

    if (nextBtn) {
        nextBtn.disabled = loadedBooks.length < booksPerPage || currentPage >= totalPages;
    }

    // Render page numbers
    paginationPages.innerHTML = '';
    const startPage = Math.max(1, currentPage - 2);
    const endPage = Math.min(totalPages, currentPage + 2);

    for (let i = startPage; i <= endPage; i++) {
        const pageBtn = document.createElement('button');
        pageBtn.className = `pagination-page ${i === currentPage ? 'active' : ''}`;
        pageBtn.textContent = i;
        pageBtn.addEventListener('click', () => {
            loadBooksForCategory(currentCategory, i);
        });
        paginationPages.appendChild(pageBtn);
    }
}

async function attachBookButtonListeners() {
    // Favorites button listeners
    document.querySelectorAll('.favorites-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const bookKey = btn.getAttribute('data-book-key');
            const book = loadedBooks.find(b => b.key === bookKey);
            const token = localStorage.getItem('token');

            if (!token) {
                alert('Please login to add favorites');
                window.location.href = 'login.html';
                return;
            }

            if (book) {
                const icon = btn.querySelector('i');
                try {
                    if (icon.classList.contains('far')) {
                        // Add to favorites
                        const response = await fetch('http://localhost:3030/favorites', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'Authorization': token
                            },
                            body: JSON.stringify(bookKey)
                        });

                        const data = await response.json();

                        if (data.success) {
                            icon.classList.remove('far');
                            icon.classList.add('fas');
                            alert(`Added "${book.title}" to favorites!`);
                        } else {
                            alert('Error adding to favorites');
                        }
                    } else {
                        // Remove from favorites
                        const response = await fetch('http://localhost:3030/favorites', {
                            method: 'DELETE',
                            headers: {
                                'Content-Type': 'application/json',
                                'Authorization': token
                            },
                            body: JSON.stringify(bookKey)
                        });

                        const data = await response.json();

                        if (data.success) {
                            icon.classList.remove('fas');
                            icon.classList.add('far');
                            alert(`Removed "${book.title}" from favorites!`);
                        } else {
                            alert('Error removing from favorites');
                        }
                    }
                } catch (error) {
                    alert('Connection error. Please try again.');
                }
            }
        });
    });

    // Read button listeners
    document.querySelectorAll('.read-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const bookKey = btn.getAttribute('data-book-key');
            const book = loadedBooks.find(b => b.key === bookKey);

            if (book) {
                try {
                    // Extract book ID from key (e.g., "/works/OL123456W" -> "OL123456W")
                    const bookId = book.key.split('/').pop();

                    // Fetch book details from our backend
                    const response = await fetch(`http://localhost:3030/book/${bookId}`);
                    const data = await response.json();

                    if (data.success) {
                        // Open book in our reading interface
                        showBookReader(data.book);
                    } else {
                        // Fallback to Open Library
                        const readUrl = `https://openlibrary.org${book.key}`;
                        window.open(readUrl, '_blank');
                    }
                } catch (error) {
                    console.error('Error fetching book details:', error);
                    // Fallback to Open Library
                    const readUrl = `https://openlibrary.org${book.key}`;
                    window.open(readUrl, '_blank');
                }
            }
        });
    });
}

// Event Listeners
document.addEventListener('DOMContentLoaded', function() {
    // Only proceed if essential elements exist
    if (!favoritesBtn || !accountBtn) {
        console.error('Essential buttons not found! Check HTML IDs.');
        return;
    }

    // Mobile Navigation Toggle
    const navToggle = document.querySelector('.nav-toggle');
    const navMenu = document.querySelector('.nav-menu');

    if (navToggle && navMenu) {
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
    }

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
    const categoryCards = document.querySelectorAll('.category-card');
    if (categoryCards.length > 0) {
        categoryCards.forEach(card => {
            card.addEventListener('click', () => {
                // Remove active class from all cards
                document.querySelectorAll('.category-card').forEach(c => c.classList.remove('active'));

                // Add active class to clicked card
                card.classList.add('active');

                // Reset for new category
                currentCategory = card.getAttribute('data-category');
                currentPage = 1;

                // Load books for the selected category
                loadBooksForCategory(currentCategory, currentPage);
            });
        });

        // Set default active category
        const defaultCategory = document.querySelector('.category-card[data-category="trending"]');
        if (defaultCategory) {
            defaultCategory.classList.add('active');
        }
    }

    // Load default category on initial load
    loadBooksForCategory('trending', currentPage);

    // Pagination event listeners - only if elements exist
    if (prevBtn) {
        prevBtn.addEventListener('click', () => {
            if (currentPage > 1) {
                loadBooksForCategory(currentCategory, currentPage - 1);
            }
        });
    }

    if (nextBtn) {
        nextBtn.addEventListener('click', () => {
            if (currentPage < totalPages && loadedBooks.length === booksPerPage) {
                loadBooksForCategory(currentCategory, currentPage + 1);
            }
        });
    }

    // Search functionality - only if elements exist
    if (searchBtn && searchInput) {
        searchBtn.addEventListener('click', () => {
            performSearch(searchInput.value);
        });

        searchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                performSearch(searchInput.value);
            }
        });
    }

    // Search function
    function performSearch(query) {
        if (query.trim() === '') return;
        currentCategory = query;
        currentPage = 1;
        loadBooksForCategory(currentCategory, currentPage);
        // Remove active class from categories
        document.querySelectorAll('.category-card').forEach(c => c.classList.remove('active'));
    }

    // Authentication-aware button event listeners
    function updateAuthButtons() {
        const token = localStorage.getItem('token');
        const user = JSON.parse(localStorage.getItem('user') || 'null');

        // Remove existing event listeners
        const newFavoritesBtn = favoritesBtn.cloneNode(true);
        const newAccountBtn = accountBtn.cloneNode(true);

        favoritesBtn.parentNode.replaceChild(newFavoritesBtn, favoritesBtn);
        accountBtn.parentNode.replaceChild(newAccountBtn, accountBtn);

        // Get updated references
        const updatedFavoritesBtn = document.getElementById('favoritesBtn');
        const updatedAccountBtn = document.getElementById('accountBtn');

        if (token && user) {
            // User is logged in - redirect to profile
            updatedFavoritesBtn.onclick = function(e) {
                e.preventDefault();
                window.location.href = 'profile.html';
            };

            updatedAccountBtn.onclick = function(e) {
                e.preventDefault();
                window.location.href = 'profile.html';
            };

            // Update account button text to show username
            updatedAccountBtn.innerHTML = `${user.username} <i class="fas fa-user"></i>`;
        } else {
            // User is not logged in - redirect to login
            updatedFavoritesBtn.onclick = function(e) {
                e.preventDefault();
                window.location.href = 'login.html';
            };

            updatedAccountBtn.onclick = function(e) {
                e.preventDefault();
                window.location.href = 'login.html';
            };

            // Reset account button text
            updatedAccountBtn.innerHTML = 'Account <i class="far fa-user"></i>';
        }
    }

    // Initialize auth buttons and check for existing favorites
    updateAuthButtons();

    // Refresh auth buttons when page gets focus (in case user logged in from another tab)
    window.addEventListener('focus', () => {
        updateAuthButtons();
    });

    // Debug: Log button status
    console.log('Auth buttons initialized');
    console.log('Account button:', document.getElementById('accountBtn'));
    console.log('Favorites button:', document.getElementById('favoritesBtn'));

    // Load user's existing favorites to show filled hearts
    async function loadUserFavorites() {
        const token = localStorage.getItem('token');
        if (!token) return;

        try {
            const response = await fetch('http://localhost:3030/favorites', {
                headers: {
                    'Authorization': token
                }
            });

            const data = await response.json();

            if (data.success) {
                // Update heart icons for favorited books
                data.favorites.forEach(bookKey => {
                    const heartBtn = document.querySelector(`[data-book-key="${bookKey}"] .favorites-btn i`);
                    if (heartBtn) {
                        heartBtn.classList.remove('far');
                        heartBtn.classList.add('fas');
                    }
                });
            }
        } catch (error) {
            console.error('Error loading user favorites:', error);
        }
    }

    // Load favorites after books are loaded
    const originalAttachBookButtonListeners = attachBookButtonListeners;
    attachBookButtonListeners = async function() {
        await originalAttachBookButtonListeners();
        loadUserFavorites(); // Load user's favorites after books are rendered
    };
});

// Book Reader Modal
function showBookReader(book) {
    // Check if this is a direct access book (from Project Gutenberg, Archive.org, etc.)
    const isDirectAccess = book.readUrl && (
        book.readUrl.includes('gutenberg.org') ||
        book.readUrl.includes('archive.org') ||
        book.readUrl.includes('openlibrary.org')
    );

    // Create modal overlay
    const modalOverlay = document.createElement('div');
    modalOverlay.className = 'book-modal-overlay';
    modalOverlay.innerHTML = `
        <div class="book-modal">
            <div class="book-modal-header">
                <h2>${book.title}</h2>
                <p>by ${book.author}</p>
                <button class="book-modal-close" onclick="closeBookReader()">&times;</button>
            </div>
            <div class="book-modal-content">
                ${book.description ? `<div class="book-description">${book.description}</div>` : ''}
                <div class="book-read-options">
                    ${isDirectAccess ? `
                        <p><strong>📖 This book is available for direct reading!</strong></p>
                        <a href="${book.readUrl}" target="_blank" class="read-external-btn direct-access">
                            <i class="fas fa-book-open"></i> Read Full Book Online
                        </a>
                        <p class="book-note">This book is available for free reading from a public domain source.</p>
                    ` : `
                        <p><strong>Read this book:</strong></p>
                        <a href="${book.readUrl}" target="_blank" class="read-external-btn">
                            <i class="fas fa-external-link-alt"></i> View on Open Library
                        </a>
                        <p class="book-note">This will open the book information page. Full text availability may vary.</p>
                    `}
                </div>
            </div>
        </div>
    `;

    // Add modal styles
    const modalStyle = document.createElement('style');
    modalStyle.textContent = `
        .book-modal-overlay {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0, 0, 0, 0.8);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10000;
            padding: 2rem;
        }

        .book-modal {
            background: white;
            border-radius: 12px;
            max-width: 600px;
            max-height: 80vh;
            width: 100%;
            overflow-y: auto;
            box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
        }

        .book-modal-header {
            padding: 2rem;
            border-bottom: 1px solid #e5e7eb;
            position: relative;
        }

        .book-modal-header h2 {
            margin: 0 0 0.5rem 0;
            font-size: 1.5rem;
            font-weight: 700;
            color: var(--dark-color);
        }

        .book-modal-header p {
            margin: 0;
            color: #6b7280;
            font-size: 1rem;
        }

        .book-modal-close {
            position: absolute;
            top: 1rem;
            right: 1rem;
            background: none;
            border: none;
            font-size: 2rem;
            cursor: pointer;
            color: #6b7280;
            width: 40px;
            height: 40px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            transition: var(--transition);
        }

        .book-modal-close:hover {
            background: #f3f4f6;
            color: var(--dark-color);
        }

        .book-modal-content {
            padding: 2rem;
        }

        .book-description {
            margin-bottom: 2rem;
            line-height: 1.6;
            color: var(--text-color);
        }

        .book-read-options {
            text-align: center;
        }

        .read-external-btn {
            display: inline-block;
            background: var(--primary-color);
            color: white;
            padding: 1rem 2rem;
            border-radius: var(--border-radius);
            text-decoration: none;
            font-weight: 600;
            transition: var(--transition);
            margin: 1rem 0;
        }

        .read-external-btn:hover {
            background: #1d4ed8;
            transform: translateY(-2px);
            box-shadow: 0 4px 15px rgba(37, 99, 235, 0.3);
        }

        .read-external-btn.direct-access {
            background: #10b981 !important;
        }

        .read-external-btn.direct-access:hover {
            background: #059669 !important;
            box-shadow: 0 4px 15px rgba(16, 185, 129, 0.3) !important;
        }

        .book-note {
            font-size: 0.9rem;
            color: #6b7280;
            font-style: italic;
            margin-top: 1rem;
        }

        @media (max-width: 768px) {
            .book-modal-overlay {
                padding: 1rem;
            }

            .book-modal {
                max-height: 90vh;
            }

            .book-modal-header,
            .book-modal-content {
                padding: 1.5rem;
            }
        }
    `;

    document.head.appendChild(modalStyle);
    document.body.appendChild(modalOverlay);

    // Close modal when clicking outside
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) {
            closeBookReader();
        }
    });

    // Close modal on escape key
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            closeBookReader();
        }
    });
}

function closeBookReader() {
    const modal = document.querySelector('.book-modal-overlay');
    if (modal) {
        modal.remove();
    }
    // Remove modal styles
    const modalStyles = document.querySelectorAll('style');
    modalStyles.forEach(style => {
        if (style.textContent.includes('book-modal')) {
            style.remove();
        }
    });
}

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
