const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = 3030;

// Middleware
app.use(cors());
app.use(express.json());

// In-memory storage (in production, use a proper database)
let users = new Map();

// Helper function to fetch books from Open Library with direct read access
async function fetchBooksFromOpenLibrary(query, limit = 20, offset = 0) {
    try {
        // First, search for books
        const searchResponse = await axios.get(
            `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit * 3}&offset=${offset}` // Get more results to filter
        );

        const books = [];

        // Process books and check for direct read access
        for (const book of searchResponse.data.docs) {
            if (books.length >= limit) break;

            try {
                // Get detailed book information
                const bookId = book.key.split('/').pop();
                const bookDetailsResponse = await axios.get(`https://openlibrary.org/works/${bookId}.json`);
                const bookDetails = bookDetailsResponse.data;

                // Check if book has direct read access to full text
                let hasDirectAccess = false;
                let readUrl = null;

                // Check for Project Gutenberg or other direct access links first
                if (bookDetails.links) {
                    const gutenbergLink = bookDetails.links.find(link =>
                        link.url && link.url.includes('gutenberg.org')
                    );
                    if (gutenbergLink) {
                        hasDirectAccess = true;
                        readUrl = gutenbergLink.url;
                    }
                }

                // Check editions for online access to full text
                if (!hasDirectAccess) {
                    try {
                        const editionsResponse = await axios.get(`https://openlibrary.org/works/${bookId}/editions.json?limit=10`);
                        const editions = editionsResponse.data.entries;

                        for (const edition of editions) {
                            if (edition.ebooks && edition.ebooks.length > 0) {
                                // Look for ebooks with read_url (full text access)
                                for (const ebook of edition.ebooks) {
                                    if (ebook.read_url) {
                                        // Prioritize Project Gutenberg and Archive.org
                                        if (ebook.read_url.includes('gutenberg.org') ||
                                            ebook.read_url.includes('archive.org')) {
                                            hasDirectAccess = true;
                                            readUrl = ebook.read_url;
                                            break;
                                        }
                                        // Also accept other full text sources
                                        else if (ebook.read_url.includes('read') ||
                                                ebook.read_url.includes('full') ||
                                                ebook.read_url.includes('text')) {
                                            hasDirectAccess = true;
                                            readUrl = ebook.read_url;
                                            break;
                                        }
                                    }
                                }
                                if (hasDirectAccess) break;
                            }
                        }
                    } catch (editionError) {
                        // Continue if editions check fails
                    }
                }

                // Also check if this is a public domain book by checking subjects
                const isPublicDomain = bookDetails.subjects &&
                    (bookDetails.subjects.some(subject =>
                        subject.toLowerCase().includes('public domain') ||
                        subject.toLowerCase().includes('gutenberg') ||
                        subject.toLowerCase().includes('free') ||
                        subject.toLowerCase().includes('classic')
                    ) || bookDetails.title.toLowerCase().includes('gutenberg'));

                // If no direct link but it's likely public domain, try to find Gutenberg version
                if (!hasDirectAccess && isPublicDomain) {
                    try {
                        // Search for the book title on Gutenberg
                        const gutenbergSearch = await axios.get(
                            `https://gutendex.com/books?search=${encodeURIComponent(book.title)}&languages=en`
                        );

                        if (gutenbergSearch.data.results && gutenbergSearch.data.results.length > 0) {
                            const gutenbergBook = gutenbergSearch.data.results[0];
                            hasDirectAccess = true;
                            readUrl = `https://www.gutenberg.org/ebooks/${gutenbergBook.id}`;
                        }
                    } catch (gutenbergError) {
                        // Continue if Gutenberg search fails
                    }
                }

                // Only include books with direct read access
                if (hasDirectAccess) {
                    books.push({
                        title: book.title,
                        author: book.author_name ? book.author_name.join(', ') : 'Unknown',
                        key: book.key,
                        cover_i: book.cover_i,
                        hasDirectAccess: true,
                        readUrl: readUrl
                    });
                }

            } catch (bookError) {
                // Skip books that can't be processed
                continue;
            }
        }

        return books;
    } catch (error) {
        console.error('Error fetching from Open Library:', error);
        return [];
    }
}

// Routes

// Register endpoint
app.post('/register', (req, res) => {
    const { username, email, password } = req.body;

    if (users.has(username)) {
        return res.json({
            success: false,
            message: 'Username already exists'
        });
    }

    const user = {
        id: users.size + 1,
        username,
        email,
        password, // In production, hash this!
        favorite_books: [],
        created_at: new Date().toISOString()
    };

    users.set(username, user);

    res.json({
        success: true,
        message: 'User registered successfully',
        user,
        token: `token_${username}`
    });
});

// Login endpoint
app.post('/login', (req, res) => {
    const { username, password } = req.body;

    const user = users.get(username);

    if (user && user.password === password) {
        res.json({
            success: true,
            message: 'Login successful',
            user,
            token: `token_${username}`
        });
    } else {
        res.json({
            success: false,
            message: 'Invalid username or password'
        });
    }
});

// Search books endpoint
app.get('/search', async (req, res) => {
    const { q, limit = 60, offset = 0 } = req.query;

    try {
        const books = await fetchBooksFromOpenLibrary(q, parseInt(limit), parseInt(offset));

        // If no direct access books found, provide fallback with regular search
        if (books.length === 0) {
            console.log('No direct access books found, falling back to regular search');
            const fallbackBooks = await fetchBooksFromOpenLibraryFallback(q, parseInt(limit), parseInt(offset));
            res.json({
                success: true,
                books: fallbackBooks,
                total: fallbackBooks.length,
                note: 'No direct access books found, showing regular search results'
            });
        } else {
            res.json({
                success: true,
                books,
                total: books.length
            });
        }
    } catch (error) {
        res.json({
            success: false,
            books: [],
            total: 0
        });
    }
});

// Fallback search function (original implementation)
async function fetchBooksFromOpenLibraryFallback(query, limit = 20, offset = 0) {
    try {
        const response = await axios.get(
            `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}&offset=${offset}`
        );

        return response.data.docs.map(book => ({
            title: book.title,
            author: book.author_name ? book.author_name.join(', ') : 'Unknown',
            key: book.key,
            cover_i: book.cover_i
        }));
    } catch (error) {
        console.error('Error fetching from Open Library fallback:', error);
        return [];
    }
}

// Get user favorites
app.get('/favorites', (req, res) => {
    const token = req.headers.authorization;

    if (!token) {
        return res.json({
            success: false,
            message: 'No token provided'
        });
    }

    const username = token.replace('token_', '');

    if (users.has(username)) {
        const user = users.get(username);
        res.json({
            success: true,
            favorites: user.favorite_books,
            user
        });
    } else {
        res.json({
            success: false,
            message: 'User not found'
        });
    }
});

// Add to favorites
app.post('/favorites', (req, res) => {
    const token = req.headers.authorization;
    const bookKey = req.body;

    if (!token) {
        return res.json({
            success: false,
            message: 'No token provided'
        });
    }

    const username = token.replace('token_', '');

    if (users.has(username)) {
        const user = users.get(username);

        if (!user.favorite_books.includes(bookKey)) {
            user.favorite_books.push(bookKey);
        }

        res.json({
            success: true,
            message: 'Book added to favorites'
        });
    } else {
        res.json({
            success: false,
            message: 'User not found'
        });
    }
});

// Remove from favorites
app.delete('/favorites', (req, res) => {
    const token = req.headers.authorization;
    const bookKey = req.body;

    if (!token) {
        return res.json({
            success: false,
            message: 'No token provided'
        });
    }

    const username = token.replace('token_', '');

    if (users.has(username)) {
        const user = users.get(username);
        user.favorite_books = user.favorite_books.filter(book => book !== bookKey);

        res.json({
            success: true,
            message: 'Book removed from favorites'
        });
    } else {
        res.json({
            success: false,
            message: 'User not found'
        });
    }
});

// Get user profile
app.get('/profile', (req, res) => {
    const token = req.headers.authorization;

    if (!token) {
        return res.json({
            success: false,
            message: 'No token provided'
        });
    }

    const username = token.replace('token_', '');

    if (users.has(username)) {
        const user = users.get(username);
        res.json({
            success: true,
            user
        });
    } else {
        res.json({
            success: false,
            message: 'User not found'
        });
    }
});

// Get book details
app.get('/book/:bookId', async (req, res) => {
    const bookId = req.params.bookId;

    try {
        // Get detailed book information from Open Library
        const bookResponse = await axios.get(`https://openlibrary.org/works/${bookId}.json`);
        const bookData = bookResponse.data;

        // Get editions for more detailed information
        let editions = [];
        try {
            const editionsResponse = await axios.get(`https://openlibrary.org/works/${bookId}/editions.json?limit=5`);
            editions = editionsResponse.data.entries || [];
        } catch (editionError) {
            console.log('Could not fetch editions');
        }

        // Try to find a reading URL or online version
        let readUrl = null;
        let hasDirectAccess = false;

        // Check if book has a Project Gutenberg ID or other online source
        if (bookData.links) {
            const gutenbergLink = bookData.links.find(link =>
                link.url && link.url.includes('gutenberg.org')
            );
            if (gutenbergLink) {
                readUrl = gutenbergLink.url;
                hasDirectAccess = true;
            }
        }

        // Check editions for online access
        if (!readUrl) {
            for (const edition of editions) {
                if (edition.ebooks && edition.ebooks.length > 0) {
                    const ebook = edition.ebooks[0];
                    if (ebook.read_url) {
                        readUrl = ebook.read_url;
                        hasDirectAccess = true;
                        break;
                    }
                }
            }
        }

        // If still no URL, provide Open Library page as fallback
        if (!readUrl) {
            readUrl = `https://openlibrary.org/works/${bookId}`;
        }

        res.json({
            success: true,
            book: {
                title: bookData.title || 'Unknown Title',
                author: bookData.authors ? bookData.authors.map(a => a.name || 'Unknown').join(', ') : 'Unknown Author',
                key: bookId,
                description: bookData.description ? (typeof bookData.description === 'string' ? bookData.description : bookData.description.value) : 'No description available',
                readUrl: readUrl,
                hasDirectAccess: hasDirectAccess,
                coverUrl: bookData.covers && bookData.covers[0] ? `https://covers.openlibrary.org/b/id/${bookData.covers[0]}-L.jpg` : null,
                subjects: bookData.subjects || [],
                publishDate: bookData.first_publish_date || 'Unknown',
                publishers: bookData.publishers || [],
                editions: editions.length,
                links: bookData.links || []
            }
        });

    } catch (error) {
        console.error('Error fetching book details:', error);
        res.json({
            success: false,
            message: 'Book not found or error fetching details'
        });
    }
});

// Get author details
app.get('/author/:authorId', async (req, res) => {
    const authorId = req.params.authorId;

    try {
        const authorResponse = await axios.get(`https://openlibrary.org/authors/${authorId}.json`);
        const authorData = authorResponse.data;

        res.json({
            success: true,
            author: {
                name: authorData.name || 'Unknown Author',
                key: authorId,
                bio: authorData.bio ? (typeof authorData.bio === 'string' ? authorData.bio : authorData.bio.value) : 'No biography available',
                birthDate: authorData.birth_date || 'Unknown',
                deathDate: authorData.death_date || 'Unknown',
                wikipedia: authorData.wikipedia || null,
                links: authorData.links || [],
                photos: authorData.photos || []
            }
        });

    } catch (error) {
        console.error('Error fetching author details:', error);
        res.json({
            success: false,
            message: 'Author not found or error fetching details'
        });
    }
});

// Get books by subject/category
app.get('/subject/:subject', async (req, res) => {
    const subject = req.params.subject;
    const { limit = 20, offset = 0 } = req.query;

    try {
        const response = await axios.get(
            `https://openlibrary.org/subjects/${encodeURIComponent(subject)}.json?limit=${limit}&offset=${offset}`
        );

        const books = response.data.works ? response.data.works.map(work => ({
            title: work.title,
            author: work.authors ? work.authors.map(a => a.name || 'Unknown').join(', ') : 'Unknown',
            key: work.key,
            cover_i: work.cover_id,
            first_publish_year: work.first_publish_year,
            subjects: work.subject || []
        })) : [];

        res.json({
            success: true,
            subject: subject,
            books: books,
            total: response.data.work_count || books.length
        });

    } catch (error) {
        console.error('Error fetching subject books:', error);
        res.json({
            success: false,
            books: [],
            total: 0
        });
    }
});

// Get trending/popular books
app.get('/trending', async (req, res) => {
    const { limit = 20 } = req.query;

    try {
        // Get recently viewed books or trending subjects
        const trendingSubjects = ['fiction', 'science_fiction', 'fantasy', 'mystery', 'romance', 'biography'];

        const books = [];

        for (const subject of trendingSubjects) {
            if (books.length >= limit) break;

            try {
                const response = await axios.get(`https://openlibrary.org/subjects/${subject}.json?limit=5`);
                if (response.data.works) {
                    const subjectBooks = response.data.works.slice(0, Math.min(5, limit - books.length)).map(work => ({
                        title: work.title,
                        author: work.authors ? work.authors.map(a => a.name || 'Unknown').join(', ') : 'Unknown',
                        key: work.key,
                        cover_i: work.cover_id,
                        first_publish_year: work.first_publish_year,
                        subjects: work.subject || [],
                        trending: true
                    }));
                    books.push(...subjectBooks);
                }
            } catch (subjectError) {
                continue;
            }
        }

        // Filter books to only include those with direct access
        const filteredBooks = [];
        for (const book of books) {
            if (filteredBooks.length >= limit) break;

            try {
                const bookId = book.key.split('/').pop();
                const bookDetailsResponse = await axios.get(`https://openlibrary.org/works/${bookId}.json`);
                const bookDetails = bookDetailsResponse.data;

                let hasDirectAccess = false;
                let readUrl = null;

                if (bookDetails.links) {
                    const gutenbergLink = bookDetails.links.find(link =>
                        link.url && link.url.includes('gutenberg.org')
                    );
                    if (gutenbergLink) {
                        hasDirectAccess = true;
                        readUrl = gutenbergLink.url;
                    }
                }

                if (hasDirectAccess) {
                    filteredBooks.push({
                        title: book.title,
                        author: book.author,
                        key: book.key,
                        cover_i: book.cover_i,
                        hasDirectAccess: true,
                        readUrl: readUrl
                    });
                }
            } catch (bookError) {
                continue;
            }
        }

        res.json({
            success: true,
            books: filteredBooks.slice(0, limit),
            total: filteredBooks.length
        });

    } catch (error) {
        console.error('Error fetching trending books:', error);
        res.json({
            success: false,
            books: [],
            total: 0
        });
    }
});

// Get book cover
app.get('/cover/:bookId/:size', async (req, res) => {
    const bookId = req.params.bookId;
    const size = req.params.size; // S, M, L

    try {
        const coverUrl = `https://covers.openlibrary.org/b/id/${bookId}-${size}.jpg`;
        const response = await axios.get(coverUrl, { responseType: 'arraybuffer' });

        res.set('Content-Type', 'image/jpeg');
        res.send(response.data);

    } catch (error) {
        console.error('Error fetching cover:', error);
        res.status(404).send('Cover not found');
    }
});

// Get book editions
app.get('/book/:bookId/editions', async (req, res) => {
    const bookId = req.params.bookId;
    const { limit = 10 } = req.query;

    try {
        const response = await axios.get(`https://openlibrary.org/works/${bookId}/editions.json?limit=${limit}`);
        const editions = response.data.entries || [];

        const formattedEditions = editions.map(edition => ({
            title: edition.title || 'Unknown Title',
            key: edition.key,
            publishDate: edition.publish_date || 'Unknown',
            publishers: edition.publishers || [],
            isbn: edition.isbn_13 || edition.isbn_10 || [],
            covers: edition.covers || [],
            ebooks: edition.ebooks || [],
            languages: edition.languages || []
        }));

        res.json({
            success: true,
            editions: formattedEditions,
            total: response.data.entries ? response.data.entries.length : 0
        });

    } catch (error) {
        console.error('Error fetching editions:', error);
        res.json({
            success: false,
            editions: [],
            total: 0
        });
    }
});

// Get books by author
app.get('/author/:authorId/books', async (req, res) => {
    const authorId = req.params.authorId;
    const { limit = 20 } = req.query;

    try {
        const response = await axios.get(`https://openlibrary.org/authors/${authorId}/works.json?limit=${limit}`);
        const books = response.data.entries || [];

        const formattedBooks = books.map(book => ({
            title: book.title,
            key: book.key,
            first_publish_year: book.first_publish_year,
            covers: book.covers || []
        }));

        res.json({
            success: true,
            books: formattedBooks,
            total: books.length
        });

    } catch (error) {
        console.error('Error fetching author books:', error);
        res.json({
            success: false,
            books: [],
            total: 0
        });
    }
});

// Get book recommendations based on a book
app.get('/recommendations/:bookId', async (req, res) => {
    const bookId = req.params.bookId;
    const { limit = 10 } = req.query;

    try {
        // Get book details first
        const bookResponse = await axios.get(`https://openlibrary.org/works/${bookId}.json`);
        const bookData = bookResponse.data;

        // Get recommendations based on subjects
        const subjects = bookData.subjects || [];
        const recommendations = [];

        if (subjects.length > 0) {
            // Use the first few subjects to find similar books
            for (const subject of subjects.slice(0, 3)) {
                if (recommendations.length >= limit) break;

                try {
                    const subjectResponse = await axios.get(`https://openlibrary.org/subjects/${encodeURIComponent(subject)}.json?limit=${Math.ceil(limit/3)}`);
                    if (subjectResponse.data.works) {
                        const subjectBooks = subjectResponse.data.works
                            .filter(work => work.key !== `/works/${bookId}`) // Exclude the original book
                            .slice(0, Math.ceil(limit/3))
                            .map(work => ({
                                title: work.title,
                                author: work.authors ? work.authors.map(a => a.name || 'Unknown').join(', ') : 'Unknown',
                                key: work.key,
                                cover_i: work.cover_id,
                                subjects: work.subject || []
                            }));
                        recommendations.push(...subjectBooks);
                    }
                } catch (subjectError) {
                    continue;
                }
            }
        }

        res.json({
            success: true,
            recommendations: recommendations.slice(0, limit),
            total: recommendations.length
        });

    } catch (error) {
        console.error('Error fetching recommendations:', error);
        res.json({
            success: false,
            recommendations: [],
            total: 0
        });
    }
});

// Logout
app.post('/logout', (req, res) => {
    res.json({
        success: true,
        message: 'Logged out successfully'
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 Backend server starting on http://localhost:${PORT}`);
    console.log('📚 Available endpoints:');
    console.log('   POST /register - Register new user');
    console.log('   POST /login - Login user');
    console.log('   GET /search?q=<query>&limit=<limit>&offset=<offset> - Search books');
    console.log('   GET /book/:bookId - Get detailed book information');
    console.log('   GET /author/:authorId - Get author details');
    console.log('   GET /author/:authorId/books - Get books by author');
    console.log('   GET /subject/:subject - Get books by subject');
    console.log('   GET /trending - Get trending/popular books');
    console.log('   GET /book/:bookId/editions - Get book editions');
    console.log('   GET /recommendations/:bookId - Get book recommendations');
    console.log('   GET /cover/:bookId/:size - Get book cover image');
    console.log('   GET /favorites - Get user favorites');
    console.log('   POST /favorites - Add book to favorites');
    console.log('   DELETE /favorites - Remove book from favorites');
    console.log('   GET /profile - Get user profile');
    console.log('   POST /logout - Logout user');
});
